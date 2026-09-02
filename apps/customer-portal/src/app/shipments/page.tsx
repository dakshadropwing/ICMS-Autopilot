'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { ShipmentOut } from '@uniex/api-client';
import { ChevronRight, Package, RefreshCw, Search } from 'lucide-react';
import { useRequireAuth } from '@/contexts/AuthContext';
import { AppShell, ShellSkeleton } from '@/components/AppShell';
import {
  Button,
  EmptyState,
  GlassCard,
  Notice,
  RowSkeleton,
  StatusPill,
} from '@/components/ui';
import { formatDate, statusLabel } from '@/lib/format';

const FILTERS = ['all', 'pending', 'in_transit', 'delivered', 'failed'] as const;

export default function ShipmentsPage() {
  const { ready } = useRequireAuth();

  const [shipments, setShipments] = useState<ShipmentOut[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { shipmentsApi } = await import('@uniex/api-client');
      setShipments(await shipmentsApi.list());
    } catch {
      setError('We could not load your shipments. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  // Filtering happens here rather than server-side: the list endpoint returns
  // the caller's own shipments and takes no query parameters.
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return shipments.filter((shipment) => {
      if (filter !== 'all' && shipment.status !== filter) return false;
      if (!needle) return true;
      return [
        shipment.booking_number,
        shipment.awb_number,
        shipment.receiver_name,
        shipment.receiver_city,
        shipment.receiver_address,
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(needle));
    });
  }, [shipments, query, filter]);

  if (!ready) return <ShellSkeleton />;

  return (
    <AppShell
      title="Shipments"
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
      <div className="mx-auto w-full max-w-4xl space-y-5">
        {error ? <Notice tone="danger">{error}</Notice> : null}

        <div className="rise space-y-4">
          <div>
            <label htmlFor="shipment-search" className="mb-2 block text-sm font-medium text-foreground">
              Search shipments
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                id="shipment-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Booking number, AWB, or destination"
                style={{ borderColor: 'var(--glass-border)' }}
                className="glass focus-ring min-h-11 w-full rounded-sm border py-3 pl-11 pr-4 text-sm text-foreground placeholder:text-muted-foreground"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
            {FILTERS.map((value) => {
              const active = filter === value;
              return (
                <button
                  key={value}
                  onClick={() => setFilter(value)}
                  aria-pressed={active}
                  className={`focus-ring min-h-11 rounded-sm px-4 text-sm transition-colors ${
                    active
                      ? 'bg-accent font-medium text-white'
                      : 'glass glass-interactive text-muted-foreground'
                  }`}
                >
                  {value === 'all' ? 'All' : statusLabel(value)}
                </button>
              );
            })}
          </div>
        </div>

        <GlassCard index={1} className="overflow-hidden">
          {loading ? (
            <RowSkeleton rows={5} />
          ) : visible.length === 0 ? (
            <EmptyState
              icon={Package}
              title={shipments.length === 0 ? 'No shipments yet' : 'Nothing matches those filters'}
              hint={
                shipments.length === 0
                  ? 'Once you book a shipment it will appear here with its live status.'
                  : 'Try a different status or clear the search box.'
              }
            />
          ) : (
            <ul>
              {visible.map((shipment, i) => (
                <li
                  key={shipment.id}
                  style={i === 0 ? undefined : { borderTop: '1px solid var(--glass-border)' }}
                >
                  <Link
                    href={`/shipments/${shipment.id}`}
                    className="glass-interactive focus-ring flex items-center gap-4 px-5 py-4"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-sm font-medium text-foreground">
                        {shipment.booking_number}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {shipment.receiver_name}
                        {shipment.receiver_city ? `, ${shipment.receiver_city}` : ''}
                        {' · '}
                        {formatDate(shipment.created_at)}
                      </p>
                    </div>
                    <StatusPill status={shipment.status} />
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-muted-foreground"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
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
