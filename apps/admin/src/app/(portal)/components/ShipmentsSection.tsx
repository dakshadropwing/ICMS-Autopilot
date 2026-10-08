'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Package, Clock, Truck } from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { adminApi, type ShipmentAdminOut } from '@/lib/api';
import { buildMonthlyShipments } from './operationsMetrics';
import {
  DashboardSkeleton,
  KpiStrip,
} from './crm/CrmDashboardPanels';

interface ShipmentsSectionProps {
  userRole: string;
}

const errorMessage = (reason: unknown) =>
  reason instanceof Error && reason.message ? reason.message : 'Failed to load shipments';

export default function ShipmentsSection({
  userRole,
}: ShipmentsSectionProps) {
  const [overview, setOverview] = useState<any>(null);
  const [shipments, setShipments] = useState<ShipmentAdminOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const endpoint = userRole === 'superadmin' ? '/api/admin/shipments?limit=500' : '/api/operations/shipments?limit=200';
      const response = await adminApi.getShipments(0, 500);
      setShipments(response || []);

      // Compute basic stats
      const total = response?.length ?? 0;
      const delivered = response?.filter(s => s.status === 'delivered').length ?? 0;
      const inTransit = response?.filter(s => ['in_transit', 'dispatched', 'out_for_delivery'].includes(s.status)).length ?? 0;
      const pending = response?.filter(s => ['pending', 'booked', 'pickup_assigned'].includes(s.status)).length ?? 0;

      setOverview({
        total_shipments: total,
        delivered_count: delivered,
        in_transit_count: inTransit,
        pending_count: pending,
      });
    } catch (err) {
      setError(errorMessage(err));
      setOverview(null);
    } finally {
      setLoading(false);
    }
  }, [userRole]);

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

  return (
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            Shipments
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Manage and track all shipments
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="btn-compact" onClick={() => void loadData()}>
            <RefreshCw size={14} aria-hidden="true" />
            Refresh
          </Button>
          <Button variant="primary" className="btn-compact order-first sm:order-last">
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
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-4 py-3"
        >
          <p className="text-sm text-red-800 dark:text-red-300">
            {error || 'Failed to load shipments'}
          </p>
          <Button variant="outline" className="btn-compact" onClick={() => void loadData()}>
            Retry
          </Button>
        </div>
      ) : stats ? (
        <KpiStrip stats={stats} monthly={null} onNavigate={() => {}} isBlueTone />
      ) : null}

      {/* Shipments table will go here - TBD */}
      <div className="text-sm text-[var(--text-subtle)]">
        Shipments table coming soon. {shipments.length} total shipments loaded.
      </div>
    </div>
  );
}
