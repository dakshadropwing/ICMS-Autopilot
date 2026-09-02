'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import type { ShipmentOut } from '@uniex/api-client';
import {
  ArrowRight,
  CheckCircle2,
  Headphones,
  Package,
  RefreshCw,
  Search,
  Truck,
  Wallet,
} from 'lucide-react';
import { useAuth, useRequireAuth } from '@/contexts/AuthContext';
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
  StatusPill,
} from '@/components/ui';
import { formatMoney } from '@/lib/format';

type Stats = {
  total: number;
  inTransit: number;
  delivered: number;
  balance: number;
};

export default function DashboardPage() {
  const { ready } = useRequireAuth();
  const { user } = useAuth();

  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<ShipmentOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { shipmentsApi, walletApi } = await import('@uniex/api-client');
      const [shipments, wallet] = await Promise.all([
        shipmentsApi.list(),
        walletApi.getBalance(),
      ]);

      setStats({
        total: shipments.length,
        inTransit: shipments.filter((s) => s.status === 'in_transit').length,
        delivered: shipments.filter((s) => s.status === 'delivered').length,
        balance: wallet.balance,
      });
      setRecent(shipments.slice(0, 5));
    } catch {
      setError('We could not load your dashboard. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  if (!ready) return <ShellSkeleton />;

  const firstName = (user?.full_name || '').split(' ')[0];

  const kpis = [
    { label: 'Total shipments', value: stats?.total, icon: Package, tint: 'text-foreground' },
    { label: 'In transit', value: stats?.inTransit, icon: Truck, tint: 'text-info' },
    { label: 'Delivered', value: stats?.delivered, icon: CheckCircle2, tint: 'text-ok' },
    {
      label: 'Wallet balance',
      value: stats ? formatMoney(stats.balance) : undefined,
      icon: Wallet,
      tint: 'text-accent',
    },
  ];

  const actions = [
    { href: '/track', label: 'Track a shipment', icon: Search },
    { href: '/shipments', label: 'My shipments', icon: Package },
    { href: '/wallet', label: 'Top up wallet', icon: Wallet },
    { href: '/support', label: 'Get support', icon: Headphones },
  ];

  return (
    <AppShell
      title="Dashboard"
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
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <div className="rise">
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {firstName ? `Welcome back, ${firstName}` : 'Welcome back'}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Here is where your shipments stand.</p>
        </div>

        {error ? <Notice tone="danger">{error}</Notice> : null}

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {kpis.map((kpi, i) => (
            <GlassCard key={kpi.label} index={i} className="p-4">
              <div className="mb-3 flex items-center gap-2">
                <kpi.icon className={`h-4 w-4 ${kpi.tint}`} strokeWidth={1.75} aria-hidden="true" />
                <FieldLabel>{kpi.label}</FieldLabel>
              </div>
              {loading ? (
                <Skeleton className="h-7 w-16" />
              ) : (
                <p className={`text-2xl font-semibold tabular-nums tracking-tight ${kpi.tint}`}>
                  {kpi.value ?? 0}
                </p>
              )}
            </GlassCard>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {actions.map((action, i) => (
            <Link
              key={action.href}
              href={action.href}
              className="glass glass-interactive focus-ring rise flex min-h-14 items-center gap-3 rounded-md px-4 text-sm font-medium text-foreground"
              style={{ '--i': i + 4 } as CSSProperties}
            >
              <action.icon
                className="h-5 w-5 shrink-0 text-accent"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {action.label}
            </Link>
          ))}
        </div>

        <GlassCard index={8} className="overflow-hidden">
          <div
            className="flex items-center justify-between px-5 py-4"
            style={{ borderBottom: '1px solid var(--glass-border)' }}
          >
            <SectionHeading>Recent shipments</SectionHeading>
            <Link
              href="/shipments"
              className="focus-ring inline-flex items-center gap-1 rounded-sm text-sm font-medium text-accent"
            >
              View all
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <RowSkeleton rows={3} />
          ) : recent.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No shipments yet"
              hint="Once you book a shipment it will appear here with its live status."
            />
          ) : (
            <ul>
              {recent.map((shipment) => (
                <li key={shipment.id} style={{ borderTop: '1px solid var(--glass-border)' }}>
                  <Link
                    href={`/shipments/${shipment.id}`}
                    className="glass-interactive focus-ring flex items-center justify-between gap-4 px-5 py-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-sm font-medium text-foreground">
                        {shipment.booking_number}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {shipment.receiver_city || shipment.receiver_address || shipment.receiver_name}
                      </p>
                    </div>
                    <StatusPill status={shipment.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
      </div>
    </AppShell>
  );
}
