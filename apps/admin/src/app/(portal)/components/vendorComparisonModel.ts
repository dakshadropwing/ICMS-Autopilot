// Pure helpers for the shipment vendor comparison. No React, no I/O: values the rate cards do not
// provide stay "Unavailable" and are never estimated here.

export interface VendorOption {
  carrier_code: string;
  courier_name: string;
  service_name: string | null;
  service_tier: string | null;
  vendor_cost: number | null;
  fuel_surcharge: number | null;
  customer_total: number | null;
  currency: string;
  transit: string | null;
  transit_max_days: number | null;
  coverage: string | null;
  restrictions: string[];
  rate_as_of: string | null;
  rate_age_days: number | null;
  rate_stale: boolean;
  requires_approval: boolean;
  labels: string[];
  recommended: boolean;
  recommendation_basis: string | null;
  missing: string[];
}

export interface VendorComparison {
  options: VendorOption[];
  unavailable_vendors: { carrier_code: string; courier_name: string; reason: string }[];
  current: { carrier_code: string | null; courier_name: string | null; service_name: string | null };
  assignable: boolean;
  stale_after_days: number;
  cost_basis: string;
}

export const UNAVAILABLE = 'Unavailable';

export const optionKey = (o: { carrier_code: string; service_name: string | null }) =>
  `${o.carrier_code}::${o.service_name ?? ''}`;

export function formatMoney(value: number | null | undefined, currency = 'INR'): string {
  if (value === null || value === undefined || Number.isNaN(value)) return UNAVAILABLE;
  return `${currency === 'INR' ? '₹' : `${currency} `}${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const formatText = (value: string | null | undefined): string => (value && value.trim() ? value : UNAVAILABLE);

export function restrictionsText(o: VendorOption): string {
  return o.restrictions.length ? o.restrictions.join('; ') : 'None on record';
}

export function badgesFor(o: VendorOption): { key: string; text: string }[] {
  const out: { key: string; text: string }[] = [];
  if (o.recommended) out.push({ key: 'recommended', text: 'Recommended' });
  if (o.labels.includes('lowest_cost')) out.push({ key: 'lowest_cost', text: 'Lowest cost' });
  if (o.labels.includes('fastest')) out.push({ key: 'fastest', text: 'Fastest' });
  return out;
}

export function rateAgeText(o: VendorOption): string {
  if (o.rate_age_days === null || o.rate_age_days === undefined) return UNAVAILABLE;
  return o.rate_age_days === 0 ? 'Updated today' : `Updated ${o.rate_age_days} day${o.rate_age_days === 1 ? '' : 's'} ago`;
}

/** Keep the admin's selection across a refresh; report it when the option is no longer offered. */
export function reconcileSelection(selectedKey: string | null, options: VendorOption[]) {
  if (!selectedKey) return { key: null as string | null, lost: false };
  const stillOffered = options.some((o) => optionKey(o) === selectedKey);
  return { key: stillOffered ? selectedKey : null, lost: !stillOffered };
}

export function isCurrent(o: VendorOption, current: VendorComparison['current']): boolean {
  return !!current.carrier_code && o.carrier_code === current.carrier_code
    && (o.service_name ?? '') === (current.service_name ?? '');
}

/** What the admin sees on the review step before confirming. */
export function reviewSummary(o: VendorOption, current: VendorComparison['current']): string[] {
  const lines = [`${o.courier_name} (${o.carrier_code}) · ${formatText(o.service_name)}`];
  lines.push(current.carrier_code
    ? `Replaces ${current.courier_name || current.carrier_code}${current.service_name ? ` · ${current.service_name}` : ''}`
    : 'No vendor is assigned yet');
  lines.push(`Vendor cost ${formatMoney(o.vendor_cost, o.currency)} · Transit ${formatText(o.transit)}`);
  if (o.rate_stale) lines.push(`Rate card ${rateAgeText(o).toLowerCase()}: may be outdated`);
  if (o.requires_approval) lines.push('Margin approval is required for this option');
  return lines;
}

export function canConfirm(args: { option: VendorOption | null; assignable: boolean; ackStale: boolean; busy: boolean; current: VendorComparison['current'] }): boolean {
  const { option, assignable, ackStale, busy, current } = args;
  if (!option || !assignable || busy) return false;
  if (isCurrent(option, current)) return false;
  return !option.rate_stale || ackStale;
}
