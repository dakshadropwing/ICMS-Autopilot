'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { WalletTransaction } from '@uniex/api-client';
import { ArrowDownLeft, ArrowUpRight, Plus, Receipt, RefreshCw } from 'lucide-react';
import { useRequireAuth } from '@/contexts/AuthContext';
import { AppShell, ShellSkeleton } from '@/components/AppShell';
import {
  Button,
  EmptyState,
  FieldLabel,
  GlassCard,
  Notice,
  RowSkeleton,
  SectionHeading,
  Skeleton,
} from '@/components/ui';
import { formatDate, formatMoney, statusLabel } from '@/lib/format';

const QUICK_AMOUNTS = [500, 1000, 2000, 5000];

/** Credit-side transaction types, per the wallet model on the backend. */
const CREDIT_TYPES = new Set(['credit', 'refund', 'bonus']);

const isCredit = (transaction: WalletTransaction) =>
  CREDIT_TYPES.has(transaction.transaction_type);

export default function WalletPage() {
  const { ready } = useRequireAuth();

  const [balance, setBalance] = useState<number | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(true);
  const [toppingUp, setToppingUp] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [result, setResult] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { walletApi } = await import('@uniex/api-client');
      const [summary, history] = await Promise.all([
        walletApi.getBalance(),
        walletApi.getTransactions(50),
      ]);
      setBalance(summary.balance);
      setTransactions(history);
    } catch {
      setLoadError('We could not load your wallet. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  const totals = useMemo(
    () =>
      transactions.reduce(
        (acc, transaction) => {
          const value = Math.abs(Number(transaction.amount));
          if (isCredit(transaction)) acc.credited += value;
          else acc.debited += value;
          return acc;
        },
        { credited: 0, debited: 0 }
      ),
    [transactions]
  );

  const topUp = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return;

    setToppingUp(true);
    setResult(null);
    try {
      const { walletApi } = await import('@uniex/api-client');
      const summary = await walletApi.topup(value);
      setBalance(summary.balance);
      setAmount('');
      setResult({ tone: 'ok', text: `${formatMoney(value)} added to your wallet.` });
      load();
    } catch {
      setResult({ tone: 'danger', text: 'That top up did not go through. No amount was charged.' });
    } finally {
      setToppingUp(false);
    }
  };

  if (!ready) return <ShellSkeleton />;

  return (
    <AppShell
      title="Wallet"
      actions={
        <Button variant="ghost" onClick={load} disabled={loading} className="px-3">
          <RefreshCw
            className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">Refresh</span>
        </Button>
      }
    >
      <div className="mx-auto w-full max-w-2xl space-y-5">
        {loadError ? <Notice tone="danger">{loadError}</Notice> : null}

        {/* The balance is the one place in the portal that earns a heavier
            surface, so it uses an accent-tinted glass panel. */}
        <GlassCard index={0} className="relative overflow-hidden p-6">
          <div
            className="pointer-events-none absolute inset-0 opacity-70"
            style={{
              background:
                'radial-gradient(28rem 16rem at 8% 0%, color-mix(in srgb, var(--accent) 26%, transparent), transparent 70%)',
            }}
            aria-hidden="true"
          />
          <div className="relative">
            <FieldLabel>Available balance</FieldLabel>
            {loading ? (
              <Skeleton className="mt-3 h-10 w-44" />
            ) : (
              <p className="mt-2 text-4xl font-semibold tabular-nums tracking-tight text-foreground">
                {formatMoney(balance)}
              </p>
            )}
          </div>
        </GlassCard>

        <div className="grid grid-cols-2 gap-4">
          <GlassCard index={1} className="p-4">
            <div className="mb-2 flex items-center gap-2">
              <ArrowDownLeft className="h-4 w-4 text-ok" strokeWidth={1.75} aria-hidden="true" />
              <FieldLabel>Credited</FieldLabel>
            </div>
            {loading ? (
              <Skeleton className="h-6 w-24" />
            ) : (
              <p className="text-xl font-semibold tabular-nums tracking-tight text-ok">
                {formatMoney(totals.credited)}
              </p>
            )}
          </GlassCard>

          <GlassCard index={2} className="p-4">
            <div className="mb-2 flex items-center gap-2">
              <ArrowUpRight className="h-4 w-4 text-danger" strokeWidth={1.75} aria-hidden="true" />
              <FieldLabel>Spent</FieldLabel>
            </div>
            {loading ? (
              <Skeleton className="h-6 w-24" />
            ) : (
              <p className="text-xl font-semibold tabular-nums tracking-tight text-danger">
                {formatMoney(totals.debited)}
              </p>
            )}
          </GlassCard>
        </div>

        <GlassCard index={3} className="p-6">
          <form onSubmit={topUp} className="space-y-4">
            <SectionHeading>Add money</SectionHeading>

            {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}

            <div className="space-y-2">
              <label htmlFor="topup-amount" className="block text-sm font-medium text-foreground">
                Amount
              </label>
              <div className="flex gap-3">
                <div className="relative flex-1">
                  <span
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
                    aria-hidden="true"
                  >
                    &#8377;
                  </span>
                  <input
                    id="topup-amount"
                    type="number"
                    min="1"
                    step="1"
                    inputMode="numeric"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    placeholder="0"
                    style={{ borderColor: 'var(--glass-border)' }}
                    className="focus-ring min-h-11 w-full rounded-sm border bg-input py-3 pl-9 pr-4 text-sm tabular-nums text-foreground placeholder:text-muted-foreground"
                  />
                </div>
                <Button type="submit" disabled={toppingUp || !amount}>
                  <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  {toppingUp ? 'Adding' : 'Add'}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2" role="group" aria-label="Quick amounts">
              {QUICK_AMOUNTS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAmount(String(value))}
                  className="glass glass-interactive focus-ring min-h-11 rounded-sm px-4 text-sm tabular-nums text-muted-foreground"
                >
                  {formatMoney(value)}
                </button>
              ))}
            </div>
          </form>
        </GlassCard>

        <GlassCard index={4} className="overflow-hidden">
          <div className="px-5 py-4" style={{ borderBottom: '1px solid var(--glass-border)' }}>
            <SectionHeading>Transaction history</SectionHeading>
          </div>

          {loading ? (
            <RowSkeleton rows={4} />
          ) : transactions.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No transactions yet"
              hint="Top ups and shipment payments will be listed here."
            />
          ) : (
            <ul>
              {transactions.map((transaction, i) => {
                const credit = isCredit(transaction);
                const Icon = credit ? ArrowDownLeft : ArrowUpRight;
                return (
                  <li
                    key={transaction.id}
                    className="flex items-center justify-between gap-4 px-5 py-4"
                    style={i === 0 ? undefined : { borderTop: '1px solid var(--glass-border)' }}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                          credit ? 'bg-ok-surface' : 'bg-danger-surface'
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 ${credit ? 'text-ok' : 'text-danger'}`}
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm text-foreground">
                          {transaction.description || statusLabel(transaction.transaction_type)}
                        </p>
                        <p className="text-xs tabular-nums text-muted-foreground">
                          {formatDate(transaction.created_at)}
                        </p>
                      </div>
                    </div>
                    <p
                      className={`shrink-0 text-sm font-medium tabular-nums ${
                        credit ? 'text-ok' : 'text-danger'
                      }`}
                    >
                      {credit ? '+' : '-'}
                      {formatMoney(Math.abs(Number(transaction.amount)))}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </GlassCard>
      </div>
    </AppShell>
  );
}
