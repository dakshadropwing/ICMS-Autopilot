'use client';

import React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MapPin,
  Package,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { BookingPreview, OpsActionResult, OpsPartyAddress } from '@/lib/opsLogisticsApi';

function formatPartyAddress(party: OpsPartyAddress): string {
  return [party.address, party.city, party.state, party.pincode, party.country]
    .filter((v): v is string => Boolean(v && String(v).trim()))
    .join(', ');
}

function formatInr(val?: number | null): string {
  return `₹${Number(val ?? 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export interface BookingPreviewCardProps {
  preview: BookingPreview;
  pendingConfirmation: boolean;
  confirmationToken?: string | null;
  executing?: boolean;
  actionResult?: OpsActionResult | null;
  errorMessage?: string | null;
  expired?: boolean;
  cancelled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function BookingPreviewCard({
  preview,
  pendingConfirmation,
  confirmationToken,
  executing = false,
  actionResult,
  errorMessage,
  expired = false,
  cancelled = false,
  onConfirm,
  onCancel,
}: BookingPreviewCardProps) {
  const quote = preview.quote;
  const surcharges =
    Number(quote.fuel_surcharge ?? 0) +
    Number(quote.remote_surcharge ?? 0) +
    Number(quote.medicine_surcharge ?? 0) +
    Number(quote.electronics_surcharge ?? 0);
  const baseShipping =
    quote.base_price !== undefined && quote.base_price !== null
      ? Number(quote.base_price) + surcharges
      : Number(quote.base_rate ?? 0) + surcharges;

  const isBooked = Boolean(actionResult?.booking_number);

  return (
    <div
      data-testid="booking-preview-card"
      className="mt-3 rounded-2xl border border-amber-500/35 bg-amber-500/[0.06] p-4 text-xs shadow-xs dark:bg-[#101826]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
          <Package className="h-4 w-4 shrink-0" />
          <span>Booking Preview — Explicit Confirmation Required</span>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
            isBooked
              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
              : expired
                ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                : cancelled
                  ? 'bg-slate-500/20 text-slate-600 dark:text-slate-300'
                  : 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
          }`}
        >
          {isBooked
            ? 'Booked'
            : expired
              ? 'Confirmation Expired'
              : cancelled
                ? 'Cancelled'
                : confirmationToken
                  ? 'One-Time Token Armed'
                  : 'Preview Only'}
        </span>
      </div>

      {/* Customer, Package & Payment */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-xl border border-black/10 bg-white/80 p-3 dark:border-white/10 dark:bg-black/25">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <UserCheck className="h-3.5 w-3.5" />
            <span>Customer &amp; Payment</span>
          </div>
          <p className="font-semibold text-slate-900 dark:text-white">
            {preview.customer.full_name || preview.customer.email || `Customer #${preview.customer.id}`}
            <span className="ml-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              (#{preview.customer.id})
            </span>
          </p>
          {preview.customer.email && (
            <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
              {preview.customer.email}
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800 dark:bg-white/10 dark:text-slate-200">
              {preview.payment_mode}
            </span>
            <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
              {preview.auto_assign_pickup ? 'Auto-assign pickup: Yes' : 'Auto-assign pickup: No'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-black/10 bg-white/80 p-3 dark:border-white/10 dark:bg-black/25">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Truck className="h-3.5 w-3.5" />
            <span>Carrier &amp; Package</span>
          </div>
          <p className="font-semibold text-slate-900 dark:text-white">
            {quote.courier_name} — {quote.service_name}
          </p>
          <p className="mt-0.5 text-slate-700 dark:text-slate-200">
            Weight: <strong>{preview.weight_kg} kg</strong>
            {preview.chargeable_weight_kg !== preview.weight_kg && (
              <span> (chargeable {preview.chargeable_weight_kg} kg)</span>
            )}
          </p>
          <p className="mt-0.5 text-slate-600 dark:text-slate-300">
            Contents: {preview.package_description || 'Not specified'}
          </p>
        </div>
      </div>

      {/* Sender & Receiver Addresses */}
      <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-xl border border-black/10 bg-white/80 p-3 dark:border-white/10 dark:bg-black/25">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <MapPin className="h-3.5 w-3.5" />
            <span>Sender Address</span>
          </div>
          <p className="font-semibold text-slate-900 dark:text-white">
            {preview.sender.name || 'Sender'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            {formatPartyAddress(preview.sender) || '—'}
          </p>
          {preview.sender.phone && (
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {preview.sender.phone}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-black/10 bg-white/80 p-3 dark:border-white/10 dark:bg-black/25">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <MapPin className="h-3.5 w-3.5" />
            <span>Receiver Address</span>
          </div>
          <p className="font-semibold text-slate-900 dark:text-white">
            {preview.receiver.name || 'Receiver'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            {formatPartyAddress(preview.receiver) || '—'}
          </p>
          {preview.receiver.phone && (
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {preview.receiver.phone}
            </p>
          )}
        </div>
      </div>

      {/* Authoritative Charges */}
      <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] p-3">
        <div>
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Shipping Charges</p>
          <p className="font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatInr(baseShipping)}
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Tax (GST)</p>
          <p className="font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatInr(quote.gst)}
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Total Amount</p>
          <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {formatInr(quote.total_price)}
          </p>
        </div>
      </div>

      {errorMessage && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-2.5 text-rose-700 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {isBooked && actionResult && (
        <div
          data-testid="booking-confirmed-receipt"
          className="mt-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 p-3 text-emerald-900 dark:text-emerald-100"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Booking Confirmed
            </span>
            <Link
              href="/shipments"
              className="font-semibold text-emerald-700 underline hover:text-emerald-600 dark:text-emerald-300"
            >
              View in Shipments
            </Link>
          </div>
          <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-3 text-[11px]">
            <div>
              <span className="text-slate-600 dark:text-slate-300">Booking #: </span>
              <strong className="font-mono">{actionResult.booking_number}</strong>
            </div>
            <div>
              <span className="text-slate-600 dark:text-slate-300">AWB: </span>
              <strong className="font-mono">{actionResult.awb_number || actionResult.booking_number}</strong>
            </div>
            <div>
              <span className="text-slate-600 dark:text-slate-300">Pickup: </span>
              <strong>
                {actionResult.assigned_rider_name
                  ? `Assigned to ${actionResult.assigned_rider_name}`
                  : actionResult.assignment_pending_reason || 'Pending manual dispatch'}
              </strong>
            </div>
          </div>
        </div>
      )}

      {pendingConfirmation && !isBooked && !expired && !cancelled && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={executing}
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {executing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            <span>{executing ? 'Booking...' : 'Confirm & Book'}</span>
          </button>
          <button
            type="button"
            disabled={executing}
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <XCircle className="h-3.5 w-3.5" />
            <span>Cancel</span>
          </button>
        </div>
      )}
    </div>
  );
}
