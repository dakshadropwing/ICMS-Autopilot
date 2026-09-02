'use client';

import { useState } from 'react';
import type { ShipmentOut } from '@uniex/api-client';
import { Search } from 'lucide-react';
import { useRequireAuth } from '@/contexts/AuthContext';
import { AppShell, ShellSkeleton } from '@/components/AppShell';
import { Timeline } from '@/components/Timeline';
import {
  Button,
  FieldLabel,
  GlassCard,
  Notice,
  SectionHeading,
  StatusPill,
} from '@/components/ui';
import { formatDate } from '@/lib/format';

export default function TrackPage() {
  const { ready } = useRequireAuth();

  const [reference, setReference] = useState('');
  const [shipment, setShipment] = useState<ShipmentOut | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  const search = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = reference.trim();
    if (!value) return;

    setSearching(true);
    setError('');
    setShipment(null);
    try {
      const { trackingApi } = await import('@uniex/api-client');
      // The tracking endpoint is keyed on booking number and returns the
      // shipment with its events already attached.
      setShipment(await trackingApi.get(value));
    } catch {
      setError(`No shipment found for ${value}. Check the number and try again.`);
    } finally {
      setSearching(false);
    }
  };

  if (!ready) return <ShellSkeleton />;

  return (
    <AppShell title="Track">
      <div className="mx-auto w-full max-w-2xl space-y-5">
        <form onSubmit={search} className="rise space-y-2">
          <label htmlFor="tracking-reference" className="block text-sm font-medium text-foreground">
            Booking number
          </label>
          <div className="flex gap-3">
            <input
              id="tracking-reference"
              type="text"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="For example UX240117045"
              aria-describedby="tracking-hint"
              style={{ borderColor: 'var(--glass-border)' }}
              className="glass focus-ring min-h-11 flex-1 rounded-sm border px-4 py-3 font-mono text-sm text-foreground placeholder:font-sans placeholder:text-muted-foreground"
            />
            <Button type="submit" disabled={searching || !reference.trim()}>
              <Search
                className={`h-4 w-4 ${searching ? 'animate-pulse' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              Track
            </Button>
          </div>
          <p id="tracking-hint" className="text-xs text-muted-foreground">
            Find this on your booking confirmation. It is not the carrier AWB number.
          </p>
        </form>

        {error ? <Notice tone="danger">{error}</Notice> : null}

        {shipment ? (
          <>
            <GlassCard index={0} className="p-6">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <FieldLabel>Booking number</FieldLabel>
                  <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-foreground">
                    {shipment.booking_number}
                  </p>
                </div>
                <StatusPill status={shipment.status} />
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-5">
                <div className="min-w-0">
                  <dt>
                    <FieldLabel>From</FieldLabel>
                  </dt>
                  <dd className="mt-1 truncate text-sm text-foreground">
                    {shipment.sender_city || shipment.sender_address || shipment.sender_name}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt>
                    <FieldLabel>To</FieldLabel>
                  </dt>
                  <dd className="mt-1 truncate text-sm text-foreground">
                    {shipment.receiver_city || shipment.receiver_address || shipment.receiver_name}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt>
                    <FieldLabel>Carrier</FieldLabel>
                  </dt>
                  <dd className="mt-1 truncate text-sm text-foreground">
                    {shipment.courier_name || 'Not assigned'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt>
                    <FieldLabel>Booked</FieldLabel>
                  </dt>
                  <dd className="mt-1 truncate text-sm text-foreground">
                    {formatDate(shipment.created_at)}
                  </dd>
                </div>
              </dl>
            </GlassCard>

            <GlassCard index={1} className="p-6">
              <div className="mb-5">
                <SectionHeading>Tracking history</SectionHeading>
              </div>
              <Timeline events={shipment.tracking_events ?? []} />
            </GlassCard>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
