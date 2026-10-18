'use client';

/**
 * The rider's run sheet — one card per job, with the contact details for
 * whichever leg the job is on, one-tap call / WhatsApp / Maps, and only the
 * state transitions that are legal from where the shipment currently is.
 */

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BadgeIndianRupee,
  Box,
  CheckCircle2,
  ChevronDown,
  Loader2,
  MapPin,
  Navigation,
  Package,
  PackageCheck,
  Phone,
  Search,
  Truck,
  Warehouse,
} from 'lucide-react';
import { RunSheetJob, RunSheetLeg } from '@/lib/api';

/** wa.me needs a country code; Indian field numbers are stored bare. */
function waNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

function mapsHref(job: RunSheetJob): string {
  if (job.latitude != null && job.longitude != null) {
    return `https://www.google.com/maps/search/?api=1&query=${job.latitude},${job.longitude}`;
  }
  const parts = [job.address, job.city, job.pincode].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts)}`;
}

const SLOT_LABELS: Record<string, string> = {
  morning: '9 AM – 12 PM',
  afternoon: '12 PM – 3 PM',
  evening: '3 PM – 6 PM',
};

function slotLabel(slot: string | null): string | null {
  if (!slot) return null;
  return SLOT_LABELS[slot.toLowerCase()] ?? slot;
}

function StatusPill({ status }: { status: string }) {
  const tone =
    status === 'ndr'
      ? 'bg-[var(--brand-light)] text-[var(--brand-hover)] border-[var(--brand-muted)]'
      : status === 'out_for_delivery'
      ? 'bg-[var(--brand-light)] text-[var(--brand-hover)] border-[var(--brand-muted)]'
      : status === 'picked_up'
      ? 'bg-[var(--brand-light)] text-[var(--brand-hover)] border-[var(--brand-muted)]'
      : 'bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-600 dark:text-slate-400 border-gray-200 dark:border-white/10';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[9px] uppercase tracking-widest font-bold border ${tone}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}

function ContactActions({ job }: { job: RunSheetJob }) {
  const phone = job.contact_phone?.trim();
  return (
    <div className="grid grid-cols-3 gap-2">
      <a
        href={phone ? `tel:${phone}` : undefined}
        aria-disabled={!phone}
        className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
          phone
            ? 'bg-[var(--bg-card)] text-[var(--text-primary)] border-gray-200 dark:border-white/10 hover:border-gray-400 active:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5'
            : 'bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 text-gray-300 dark:text-slate-600 border-gray-100 dark:border-white/10 pointer-events-none'
        }`}
      >
        <Phone size={13} /> Call
      </a>
      <a
        href={phone ? `https://wa.me/${waNumber(phone)}` : undefined}
        target="_blank"
        rel="noopener noreferrer"
        aria-disabled={!phone}
        className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
          phone
            ? 'bg-[var(--bg-card)] text-[#25D366] border-gray-200 dark:border-white/10 hover:border-[#25D366] active:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5'
            : 'bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 text-gray-300 dark:text-slate-600 border-gray-100 dark:border-white/10 pointer-events-none'
        }`}
      >
        <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden>
          <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.97-.95 1.17-.17.2-.35.22-.65.07-.3-.15-1.12-.41-2.14-1.32-.79-.71-1.33-1.58-1.48-1.88-.15-.3-.02-.46.13-.61.15-.15.3-.35.45-.53.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.2-.24-.58-.49-.5-.67-.5h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.01-1.04 2.47 0 1.46 1.06 2.87 1.21 3.07.15.2 2.09 3.34 5.08 4.55 2.99 1.21 3.32.97 3.92.92.6-.05 1.93-.79 2.2-1.56.27-.77.27-1.42.2-1.56-.08-.15-.28-.22-.58-.37z" />
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.46 1.32 4.96L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm0 18.13c-1.56 0-3.09-.42-4.43-1.21l-.32-.19-3.28.86.88-3.2-.21-.33a8.16 8.16 0 01-1.25-4.35c0-4.54 3.7-8.23 8.24-8.23s8.23 3.69 8.23 8.23-3.69 8.42-8.23 8.42z" />
        </svg>
        WhatsApp
      </a>
      <a
        href={mapsHref(job)}
        target="_blank"
        rel="noopener noreferrer"
        className="premium-bezel flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold text-[var(--brand-hover)] hover:border-[var(--brand-muted)] active:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 transition-colors"
      >
        <Navigation size={13} /> Maps
      </a>
    </div>
  );
}

function JobCard({
  job,
  busy,
  onStatus,
  onPickup,
  onPod,
  onNdr,
  onCash,
  onHubInward,
}: {
  job: RunSheetJob;
  busy: boolean;
  onStatus: (job: RunSheetJob, status: string, label: string) => void;
  onPickup: (job: RunSheetJob) => void;
  onPod: (job: RunSheetJob) => void;
  onNdr: (job: RunSheetJob) => void;
  onCash: (job: RunSheetJob) => void;
  onHubInward?: (job: RunSheetJob) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="premium-bezel ,0,0,0.04)] overflow-hidden">
      <div className="p-4">
        {/* Top row */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-[var(--text-primary)] leading-tight truncate">
                {job.contact_name}
              </span>
              <StatusPill status={job.status} />
              {job.is_pickup_otp_verified && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 size={10} /> Handover OK
                </span>
              )}
            </div>
            <div className="text-[11px] text-gray-500 dark:text-slate-400 font-medium mt-0.5 truncate">
              {job.booking_number}
              {job.awb_number ? ` · ${job.awb_number}` : ''}
            </div>
          </div>
          {job.is_cash && (
            <span
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold border flex-shrink-0 ${
                job.is_cash_collected
                  ? 'bg-green-50 text-green-700 border-green-200'
                  : 'bg-[var(--brand-light)] text-[var(--brand-hover)] border-[var(--brand-muted)]'
              }`}
            >
              <BadgeIndianRupee size={11} />
              {job.is_cash_collected
                ? 'Cash in'
                : `₹${(job.amount_due ?? 0).toLocaleString('en-IN')}`}
            </span>
          )}
        </div>

        {/* Address */}
        <div className="mt-3 flex items-start gap-2 text-xs text-gray-600 dark:text-slate-400 font-medium">
          <MapPin size={13} className="mt-0.5 text-gray-400 dark:text-slate-500 flex-shrink-0" />
          <span className="leading-snug">
            {[job.address, job.city, job.pincode].filter(Boolean).join(', ') ||
              'No address on file'}
            {job.leg === 'delivery' && job.country ? ` · ${job.country}` : ''}
          </span>
        </div>

        {/* Meta chips */}
        <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
          {slotLabel(job.pickup_slot) && (
            <span className="px-2 py-0.5 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 rounded-md text-[10px] font-bold text-gray-600 dark:text-slate-400">
              {slotLabel(job.pickup_slot)}
            </span>
          )}
          {job.pickup_date && (
            <span className="px-2 py-0.5 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 rounded-md text-[10px] font-bold text-gray-600 dark:text-slate-400">
              {job.pickup_date}
            </span>
          )}
          <span className="px-2 py-0.5 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 rounded-md text-[10px] font-bold text-gray-600 dark:text-slate-400">
            {(job.chargeable_weight ?? job.actual_weight ?? 0).toFixed(2)} kg
          </span>
          {job.ndr_attempts > 0 && (
            <span className="px-2 py-0.5 bg-[var(--brand-light)] text-[var(--brand-hover)] rounded-md text-[10px] font-bold border border-[var(--brand-muted)]">
              {job.ndr_attempts} failed attempt{job.ndr_attempts > 1 ? 's' : ''}
            </span>
          )}
        </div>

        {/* Contact */}
        <div className="mt-3.5">
          <ContactActions job={job} />
        </div>

        {/* Primary actions */}
        <div className="mt-2.5 flex gap-2">
          {job.leg === 'pickup' && (
            <>
              <button
                onClick={() => onPickup(job)}
                className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-xs font-bold text-white bg-[#171A17] hover:bg-black shadow-[0_3px_10px_rgba(0,0,0,0.15)] transition-colors"
              >
                <PackageCheck size={14} />
                Perform Pickup (OTP Flow)
              </button>
              <button
                onClick={() => onNdr(job)}
                className="px-3.5 py-3 rounded-xl text-xs font-bold text-[var(--brand-hover)] bg-[var(--brand-light)] border border-[var(--brand-muted)] hover:bg-[var(--brand-muted)] transition-colors"
                aria-label="Log failed pickup"
              >
                <AlertTriangle size={14} />
              </button>
            </>
          )}

          {job.leg === 'handover' && (
            <button
              onClick={() => (onHubInward ? onHubInward(job) : onStatus(job, 'received_hub', 'Inward scanned at hub'))}
              disabled={busy}
              className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-xs font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] disabled:opacity-60 shadow-[0_3px_10px_rgba(67,56,202,0.25)] transition-colors"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Warehouse size={14} />}
              Hub Inward (Photo & Weight)
            </button>
          )}

          {job.leg === 'delivery' && (
            <>
              {job.status === 'customs_cleared' ? (
                <button
                  onClick={() => onStatus(job, 'out_for_delivery', 'Out for delivery')}
                  disabled={busy}
                  className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-xs font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] disabled:opacity-60 shadow-[0_3px_10px_rgba(67,56,202,0.25)] transition-colors"
                >
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <Truck size={14} />}
                  Start delivery
                </button>
              ) : (
                <button
                  onClick={() => onPod(job)}
                  className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-xs font-bold text-white bg-[var(--brand-primary)] hover:bg-[#245C2C] shadow-[0_3px_10px_rgba(44,110,53,0.25)] transition-colors"
                >
                  <CheckCircle2 size={14} /> Delivered — capture POD
                </button>
              )}
              <button
                onClick={() => onNdr(job)}
                className="px-3.5 py-3 rounded-xl text-xs font-bold text-[var(--brand-hover)] bg-[var(--brand-light)] border border-[var(--brand-muted)] hover:bg-[var(--brand-muted)] transition-colors"
                aria-label="Log failed delivery"
              >
                <AlertTriangle size={14} />
              </button>
            </>
          )}
        </div>

        {/* Details toggle */}
        <button
          onClick={() => setOpen((v) => !v)}
          className="mt-2 w-full min-h-10 flex items-center justify-center gap-1 text-[11px] font-bold text-gray-400 hover:text-gray-700 dark:text-slate-300 py-1 transition-colors"
        >
          Parcel details
          <ChevronDown
            size={13}
            className={`transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {open && (
        <div className="px-4 pb-4 pt-1 bg-[#FAFBFC] dark:bg-[var(--bg-card)] border-t border-gray-100 dark:border-white/10 space-y-2">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px] pt-3">
            <div>
              <div className="uppercase tracking-widest font-bold text-gray-400 dark:text-slate-500">
                {job.leg === 'delivery' ? 'Shipper' : 'Consignee'}
              </div>
              <div className="font-semibold text-[var(--text-primary)] mt-0.5">
                {job.counterparty_name ?? '—'}
              </div>
            </div>
            <div>
              <div className="uppercase tracking-widest font-bold text-gray-400 dark:text-slate-500">
                Destination
              </div>
              <div className="font-semibold text-[var(--text-primary)] mt-0.5">{job.country ?? '—'}</div>
            </div>
            <div>
              <div className="uppercase tracking-widest font-bold text-gray-400 dark:text-slate-500">Category</div>
              <div className="font-semibold text-[var(--text-primary)] mt-0.5">{job.category ?? '—'}</div>
            </div>
            <div>
              <div className="uppercase tracking-widest font-bold text-gray-400 dark:text-slate-500">Payment</div>
              <div className="font-semibold text-[var(--text-primary)] mt-0.5">
                {job.payment_mode?.replace(/_/g, ' ') ?? '—'} · {job.payment_status ?? '—'}
              </div>
            </div>
          </div>
          {job.special_instructions && (
            <div className="px-3 py-2.5 bg-[var(--brand-light)] border border-[var(--brand-muted)] rounded-xl text-[11px] font-semibold text-[var(--brand-hover)]">
              <span className="uppercase tracking-widest text-[9px] font-bold block mb-0.5">
                Special instructions
              </span>
              {job.special_instructions}
            </div>
          )}
          {job.rescheduled_date && (
            <div className="text-[11px] font-semibold text-[var(--brand-hover)]">
              Re-attempt scheduled for {job.rescheduled_date}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const LEG_EMPTY: Record<RunSheetLeg, { icon: React.ReactNode; text: string }> = {
  pickup: { icon: <Package size={28} />, text: 'No pickups pending. Nice work.' },
  handover: {
    icon: <Warehouse size={28} />,
    text: 'Nothing waiting to be scanned into the hub.',
  },
  delivery: { icon: <Truck size={28} />, text: 'No deliveries assigned right now.' },
};

export default function RunSheetSection({
  leg,
  jobs,
  busyId,
  onStatus,
  onPickup,
  onPod,
  onNdr,
  onCash,
  onHubInward,
}: {
  leg: RunSheetLeg;
  jobs: RunSheetJob[];
  busyId: number | null;
  onStatus: (job: RunSheetJob, status: string, label: string) => void;
  onPickup: (job: RunSheetJob) => void;
  onPod: (job: RunSheetJob) => void;
  onNdr: (job: RunSheetJob) => void;
  onCash: (job: RunSheetJob) => void;
  onHubInward?: (job: RunSheetJob) => void;
}) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter((j) =>
      [j.booking_number, j.awb_number, j.contact_name, j.contact_phone, j.city, j.pincode]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [jobs, query]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500"
          size={15}
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Booking, AWB, name, phone or pincode"
          className="premium-bezel w-full pl-10 pr-4 py-3 text-sm font-medium outline-none focus:border-[var(--brand-muted)] transition-colors"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="premium-bezel py-14 px-6 text-center">
          <div className="text-gray-300 dark:text-slate-600 flex justify-center mb-3">
            {query ? <Search size={28} /> : LEG_EMPTY[leg].icon}
          </div>
          <p className="text-sm font-semibold text-gray-500 dark:text-slate-400">
            {query ? `Nothing matches "${query}".` : LEG_EMPTY[leg].text}
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
              {filtered.length} job{filtered.length === 1 ? '' : 's'}
            </span>
            {query && (
              <button
                onClick={() => setQuery('')}
                className="min-h-10 px-2 -mr-2 text-[11px] font-bold text-[var(--brand-hover)] hover:underline flex items-center gap-1"
              >
                Clear <ArrowRight size={11} />
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
            {filtered.map((job) => (
              <JobCard
                key={`${job.leg}-${job.id}`}
                job={job}
                busy={busyId === job.id}
                onStatus={onStatus}
                onPickup={onPickup}
                onPod={onPod}
                onNdr={onNdr}
                onCash={onCash}
                onHubInward={onHubInward}
              />
            ))}
          </div>
          <div className="flex items-center justify-center gap-1.5 py-4 text-[11px] font-semibold text-gray-400 dark:text-slate-500">
            <Box size={12} /> End of run sheet
          </div>
        </>
      )}
    </div>
  );
}
