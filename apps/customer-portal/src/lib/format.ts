/**
 * Shared formatting helpers.
 *
 * Currency and dates are locale-aware (en-IN) and every numeric display in
 * the portal routes through here, so figures line up in tabular columns
 * instead of each page hand-rolling toLocaleString.
 */

export type StatusTone = 'ok' | 'info' | 'warn' | 'danger' | 'neutral';

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

export function formatMoney(value: number | null | undefined): string {
  return currency.format(Number(value ?? 0));
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not recorded';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not recorded';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Turns an API status slug into readable title case. */
export function statusLabel(status: string | null | undefined): string {
  if (!status) return 'Unknown';
  return status
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

/**
 * Maps a shipment or ticket status onto a semantic tone. Tone drives both a
 * color and an icon at the call site, so status is never conveyed by color
 * alone.
 */
export function statusTone(status: string | null | undefined): StatusTone {
  switch (status) {
    case 'delivered':
    case 'resolved':
    case 'approved':
    case 'closed':
      return 'ok';
    case 'in_transit':
    case 'picked_up':
    case 'out_for_delivery':
    case 'open':
      return 'info';
    case 'pending':
    case 'in_progress':
    case 'processing':
      return 'warn';
    case 'failed':
    case 'cancelled':
    case 'rejected':
      return 'danger';
    default:
      return 'neutral';
  }
}
