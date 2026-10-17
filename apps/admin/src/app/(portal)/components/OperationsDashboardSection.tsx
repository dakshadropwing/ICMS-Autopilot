'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { adminApi, type ReportsOverview, type ShipmentAdminOut } from '@/lib/api';
import { buildMonthlyShipments } from './operationsMetrics';
import {
  DashboardSkeleton,
  KpiStrip,
} from './crm/CrmDashboardPanels';

interface OperationsDashboardProps {
  onNavigate: (section: string) => void;
  onOpenNewBooking: () => void;
}

const errorMessage = (reason: unknown) =>
  reason instanceof Error && reason.message ? reason.message : 'Failed to load Operations dashboard';

export default function OperationsDashboardSection({
  onNavigate,
  onOpenNewBooking,
}: OperationsDashboardProps) {
  const [overview, setOverview] = useState<ReportsOverview | null>(null);
  const [shipments, setShipments] = useState<ShipmentAdminOut[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    const [overviewRes, shipmentsRes] = await Promise.allSettled([
      adminApi.getReportsOverview(),
      adminApi.getShipments(0, 100),
    ]);
    if (overviewRes.status === 'fulfilled') {
      setOverview(overviewRes.value);
    } else {
      setOverview(null);
      setError(errorMessage(overviewRes.reason));
    }
    setShipments(shipmentsRes.status === 'fulfilled' ? shipmentsRes.value : null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const stats = overview
    ? {
        totalLeads: overview.total_shipments,
        qualified: overview.in_transit_count,
        converted: overview.delivered_count,
        followupsOverdue: overview.pending_count,
      }
    : null;

  const monthly = useMemo(
    () => (shipments ? buildMonthlyShipments(shipments, 6).map(m => ({
      key: m.month,
      label: m.month,
      leads: m.count,
      converted: m.delivered,
      value: 0, inTransit: m.inTransit, pending: m.pending
    })) : null),
    [shipments]
  );

  return (
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            Operations Overview
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Monitor shipments, bookings, and operational metrics
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="btn-compact" onClick={() => void loadData()}>
            <RefreshCw size={14} aria-hidden="true" />
            Refresh
          </Button>
          <Button variant="primary" className="btn-compact order-first sm:order-last" onClick={onOpenNewBooking}>
            <Plus size={14} aria-hidden="true" />
            New Booking
          </Button>
        </div>
      </header>

      {loading ? (
        <DashboardSkeleton />
      ) : error || !overview ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 dark:border-red-500/30 dark:bg-red-500/10 px-4 py-3"
        >
          <p className="text-sm text-red-800 dark:text-red-300">
            {error || 'Failed to load Operations dashboard'}
          </p>
          <Button variant="outline" className="btn-compact" onClick={() => void loadData()}>
            Retry
          </Button>
        </div>
      ) : stats ? (
        <KpiStrip stats={stats} monthly={monthly} onNavigate={onNavigate} isBlueTone />
      ) : null}
    </div>
  );
}
