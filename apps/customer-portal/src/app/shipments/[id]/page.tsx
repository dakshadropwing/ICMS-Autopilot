'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { ShipmentOut } from '@uniex/api-client';
import { ArrowLeft, PackageX } from 'lucide-react';
import { useRequireAuth } from '@/contexts/AuthContext';
import { AppShell, ShellSkeleton } from '@/components/AppShell';
import { Timeline } from '@/components/Timeline';
import {
  EmptyState,
  FieldLabel,
  GlassCard,
  Notice,
  SectionHeading,
  Skeleton,
  StatusPill,
} from '@/components/ui';
import { formatDate, formatMoney } from '@/lib/format';

export default function ShipmentDetailPage() {
  const { ready } = useRequireAuth();
  const params = useParams<{ id: string }>();
  const id = Number(params.id);

  const [shipment, setShipment] = useState<ShipmentOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!Number.isFinite(id)) {
      setError('That shipment reference is not valid.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { shipmentsApi } = await import('@uniex/api-client');
      // Tracking events come embedded on the shipment, so one call is enough.
      setShipment(await shipmentsApi.get(id));
    } catch {
      setError('We could not load this shipment. It may have been removed, or the connection failed.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  if (!ready) return <ShellSkeleton />;

  const backLink = (
    <Link
      href="/shipments"
      className="glass glass-interactive focus-ring inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-foreground"
    >
      <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      <span className="hidden sm:inline">Shipments</span>
    </Link>
  );

  const details = shipment
    ? [
        { label: 'From', value: shipment.sender_city || shipment.sender_address || shipment.sender_name },
        {
          label: 'To',
          value: shipment.receiver_city || shipment.receiver_address || shipment.receiver_name,
        },
        { label: 'Chargeable weight', value: `${shipment.chargeable_weight ?? shipment.actual_weight} kg` },
        { label: 'Carrier', value: shipment.courier_name || 'Not assigned' },
        { label: 'Booked', value: formatDate(shipment.created_at) },
        { label: 'Amount', value: formatMoney(shipment.total_price) },
      ]
    : [];

  return (
    <AppShell title={shipment?.booking_number || 'Shipment'} actions={backLink}>
      <div className="mx-auto w-full max-w-2xl space-y-5">
        {error ? <Notice tone="danger">{error}</Notice> : null}

        {loading ? (
          <GlassCard className="space-y-4 p-6">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-2/3" />
          </GlassCard>
        ) : !shipment ? (
          <GlassCard>
            <EmptyState
              icon={PackageX}
              title="Shipment not found"
              hint="Head back to your shipments list and pick another one."
              action={
                <Link
                  href="/shipments"
                  className="focus-ring inline-flex min-h-11 items-center rounded-md bg-accent px-5 text-sm font-medium text-white"
                >
                  Back to shipments
                </Link>
              }
            />
          </GlassCard>
        ) : (
          <>
            <GlassCard index={0} className="p-6">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <FieldLabel>Booking number</FieldLabel>
                  <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-foreground">
                    {shipment.booking_number}
                  </p>
                  {shipment.awb_number ? (
                    <p className="mt-1 font-mono text-xs text-muted-foreground">
                      AWB {shipment.awb_number}
                    </p>
                  ) : null}
                </div>
                <StatusPill status={shipment.status} />
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-5">
                {details.map((row) => (
                  <div key={row.label} className="min-w-0">
                    <dt>
                      <FieldLabel>{row.label}</FieldLabel>
                    </dt>
                    <dd className="mt-1 truncate text-sm text-foreground">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </GlassCard>

            <GlassCard index={1} className="p-6">
              <div className="mb-5">
                <SectionHeading>Tracking history</SectionHeading>
              </div>
              <Timeline events={shipment.tracking_events ?? []} />
            </GlassCard>
          </>
        )}
      </div>
    </AppShell>
  );
}
