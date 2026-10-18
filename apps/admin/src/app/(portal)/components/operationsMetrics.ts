import { type ShipmentAdminOut } from '@/lib/api';

export interface MonthlyShipments {
  month: string;
  count: number;
  delivered: number;
  pending: number;
  inTransit: number;
}

/**
 * Buckets shipments by created month and computes counts per status.
 * Used for trend charts and monthly comparisons.
 */
export function buildMonthlyShipments(
  shipments: ShipmentAdminOut[],
  months: number
): MonthlyShipments[] {
  const now = new Date();
  const result: MonthlyShipments[] = [];

  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const monthKey = d.toISOString().slice(0, 7); // YYYY-MM
    const monthLabel = d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

    const monthShipments = shipments.filter(
      (s) => s.created_at?.slice(0, 7) === monthKey
    );

    result.push({
      month: monthLabel,
      count: monthShipments.length,
      delivered: monthShipments.filter((s) => s.status === 'delivered').length,
      pending: monthShipments.filter(
        (s) => s.status === 'pending' || s.status === 'booked'
      ).length,
      inTransit: monthShipments.filter((s) =>
        ['in_transit', 'dispatched', 'out_for_delivery'].includes(s.status)
      ).length,
    });
  }

  return result;
}

export const formatCompactInr = (n: number) => {
  if (n >= 1_000_000) return `₹${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `₹${(n / 1_000).toFixed(1)}K`;
  return `₹${n}`;
};

export const relativeDay = (isoDate: string | null) => {
  if (!isoDate) return 'Unknown';
  const d = new Date(isoDate);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  const dateOnly = (date: Date) =>
    date.toISOString().split('T')[0];
  const targetDate = isoDate.split('T')[0];

  if (targetDate === dateOnly(today)) return 'Today';
  if (targetDate === dateOnly(yesterday)) return 'Yesterday';
  if (targetDate === dateOnly(tomorrow)) return 'Tomorrow';

  const days = Math.floor(
    (d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (days < 0) return `${-days}d ago`;
  if (days > 0) return `In ${days}d`;
  return 'Today';
};

export const trendDelta = (
  current: number,
  previous: number
): { pct: number; label: string } => {
  if (previous === 0) return { pct: current > 0 ? 100 : 0, label: 'New' };
  const pct = Math.round(((current - previous) / previous) * 100);
  return { pct, label: pct >= 0 ? `↑${pct}%` : `↓${Math.abs(pct)}%` };
};

/**
 * Rounds axis values to human-friendly increments.
 * For use in chart Y-axis calculations.
 */
export const niceScale = (min: number, max: number, ticks = 4) => {
  if (min === max) return { min: 0, max: 10, step: 2 };

  const range = max - min;
  const unitRange = range / ticks;
  const magnitude = Math.floor(Math.log10(unitRange));
  const normalized = unitRange / Math.pow(10, magnitude);

  let step = 1;
  if (normalized > 5) step = 5;
  else if (normalized > 2) step = 2;

  step *= Math.pow(10, magnitude);
  return {
    min: Math.floor(min / step) * step,
    max: Math.ceil(max / step) * step,
    step,
  };
};
