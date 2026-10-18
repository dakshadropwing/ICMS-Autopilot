"use client";

import { useEffect, useState } from "react";
import {
  Calculator,
  PackageCheck,
  Send,
  ShieldAlert,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { Button, cn } from "@uniex/shared-ui";
import { crmApi, type CRMQuotation, type QuotationBreakdown } from "@/lib/api";
import CrmDialogFrame, { crmFormControlClass } from "./CrmDialogFrame";
import { IconChip, PanelError, Tag, TONES } from "./CrmDashboardPanels";
import { leadErrorMessage } from "./leadModel";
import {
  quoteDate,
  quoteMoney,
  quotePricePreview,
  quoteStatus,
} from "./quoteModel";

export default function QuotationReview({
  quote,
  onClose,
  onSave,
  onBook,
}: {
  quote: CRMQuotation;
  onClose: () => void;
  onSave: (
    status: string,
    discount: number,
    notes: string,
  ) => Promise<CRMQuotation>;
  onBook: (quote: CRMQuotation) => void;
}) {
  const [breakdown, setBreakdown] = useState<QuotationBreakdown | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [discount, setDiscount] = useState(String(quote.discount_amount));
  const [notes, setNotes] = useState(quote.notes ?? "");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    crmApi
      .getQuoteBreakdown(quote.id)
      .then((result) => {
        if (current) setBreakdown(result);
      })
      .catch((failure: unknown) => {
        if (current)
          setLoadError(
            leadErrorMessage(failure, "Could not load pricing. Try again."),
          );
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [quote.id, retry]);
  const status = quoteStatus(quote);
  const amount = Number(discount);
  const validDiscount =
    discount.trim() !== "" &&
    Number.isFinite(amount) &&
    amount >= 0 &&
    (!breakdown || amount <= breakdown.subtotal_before_discount);
  const preview =
    breakdown && validDiscount ? quotePricePreview(breakdown, amount) : null;
  const changed = amount !== quote.discount_amount;
  const booked = !!quote.converted_shipment_id;
  const needsReview =
    changed ||
    breakdown?.requires_ceo_approval ||
    (preview !== null && preview.margin < 0);
  const money = (value: number) =>
    quoteMoney(value, breakdown?.currency ?? quote.currency);
  const submit = async (nextStatus: string, book = false) => {
    if (!validDiscount || !breakdown || busy) return;
    setBusy(true);
    setError("");
    try {
      const updated = await onSave(nextStatus, amount, notes);
      if (book) onBook(updated);
      else onClose();
    } catch (failure) {
      setError(
        leadErrorMessage(
          failure,
          "Could not update this quotation. Try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <CrmDialogFrame
      title="Quotation review"
      subtitle={`${quote.quote_number} · Created ${quoteDate(quote.created_at)}`}
      tone="orange"
      wide
      busy={busy}
      onClose={onClose}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-base font-semibold text-[var(--text-primary)]">
              {quote.origin_country} → {quote.destination_country}
            </p>
            <p className="mt-1 text-xs text-[var(--text-subtle)]">
              {quote.courier_name || "Carrier pending"} · {quote.service_name} ·{" "}
              {quote.estimated_days || "Delivery estimate unavailable"}
            </p>
          </div>
          <Tag tone={TONES[status.tone]}>{status.label}</Tag>
        </div>
        <dl className="grid grid-cols-3 gap-3 border-y border-[var(--border-soft)] py-3 text-xs">
          <div>
            <dt className="text-[var(--text-subtle)]">Actual weight</dt>
            <dd className="mt-1 font-medium text-[var(--text-primary)]">
              {quote.actual_weight} kg
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-subtle)]">Chargeable</dt>
            <dd className="mt-1 font-medium text-[var(--text-primary)]">
              {quote.chargeable_weight} kg
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-subtle)]">Dimensions</dt>
            <dd className="mt-1 font-medium text-[var(--text-primary)]">
              {quote.length} × {quote.width} × {quote.height} cm
            </dd>
          </div>
        </dl>
        {loading ? (
          <div aria-busy="true" className="space-y-3">
            <span role="status" className="sr-only">
              Loading cost and margin breakdown
            </span>
            <div className="skeleton h-44 rounded-lg" />
            <div className="skeleton h-24 rounded-lg" />
          </div>
        ) : loadError ? (
          <PanelError
            message={loadError}
            onRetry={() => {
              setLoading(true);
              setLoadError("");
              setRetry((value) => value + 1);
            }}
          />
        ) : (
          breakdown && (
            <>
              <div className="grid grid-cols-1 gap-5 @2xl:grid-cols-2">
                <section aria-label="Vendor cost breakdown">
                  <div className="mb-3 flex items-center gap-2.5">
                    <IconChip icon={Truck} tone="slate" />
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Vendor cost
                    </h3>
                  </div>
                  <dl className="space-y-3 text-[13px]">
                    {[
                      ["Base tariff", breakdown.vendor_base_cost],
                      ["Fuel surcharge", breakdown.fuel_surcharge],
                      ["GST", breakdown.gst_amount],
                      ["Special surcharges", breakdown.special_surcharges],
                    ].map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-3">
                        <dt className="text-[var(--text-subtle)]">{label}</dt>
                        <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                          {money(Number(value))}
                        </dd>
                      </div>
                    ))}
                    <div className="flex justify-between gap-3 border-t border-[var(--border-default)] pt-3 font-semibold text-[var(--text-primary)]">
                      <dt>Total vendor cost</dt>
                      <dd className="tabular-nums">
                        {money(breakdown.total_vendor_cost)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 text-xs text-[var(--text-subtle)]">
                      <dt>Pickup payout allowance</dt>
                      <dd className="tabular-nums">
                        {money(breakdown.pickup_executive_payout)}
                      </dd>
                    </div>
                  </dl>
                </section>
                <section
                  aria-label="Customer price"
                  className="rounded-lg bg-[var(--bg-hover)] p-4"
                >
                  <div className="mb-3 flex items-center gap-2.5">
                    <IconChip icon={Calculator} tone="orange" />
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Customer price
                    </h3>
                  </div>
                  <div className="mb-3 flex justify-between gap-3 text-[13px]">
                    <span className="text-[var(--text-subtle)]">
                      Before discount
                    </span>
                    <span className="font-medium tabular-nums text-[var(--text-primary)]">
                      {money(breakdown.subtotal_before_discount)}
                    </span>
                  </div>
                  <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                    Negotiated discount ({breakdown.currency})
                    <input
                      disabled={busy || booked}
                      type="number"
                      min="0"
                      max={breakdown.subtotal_before_discount}
                      step="0.01"
                      value={discount}
                      onChange={(event) => setDiscount(event.target.value)}
                      aria-invalid={!validDiscount}
                      aria-describedby={
                        !validDiscount ? "quote-discount-error" : undefined
                      }
                      className={crmFormControlClass}
                    />
                  </label>
                  {!validDiscount && (
                    <p
                      id="quote-discount-error"
                      className="mt-2 text-xs text-red-700 dark:text-red-300"
                    >
                      Enter a discount between 0 and{" "}
                      {money(breakdown.subtotal_before_discount)}.
                    </p>
                  )}
                  <div
                    aria-live="polite"
                    className="mt-4 border-t border-[var(--border-default)] pt-3"
                  >
                    <p className="text-xs text-[var(--text-subtle)]">
                      {changed ? "Proposed customer total" : "Customer total"}
                    </p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-[var(--text-primary)]">
                      {preview ? money(preview.total) : "—"}
                    </p>
                  </div>
                </section>
              </div>
              <div
                className={cn(
                  "flex items-start gap-3 rounded-lg p-3",
                  needsReview ? TONES.amber.tint : TONES.brand.tint,
                )}
              >
                {needsReview ? (
                  <ShieldAlert
                    size={19}
                    aria-hidden="true"
                    className="shrink-0 text-amber-700 dark:text-amber-300"
                  />
                ) : (
                  <ShieldCheck
                    size={19}
                    aria-hidden="true"
                    className="shrink-0 text-emerald-700 dark:text-emerald-300"
                  />
                )}
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[var(--text-primary)]">
                    {changed
                      ? "Discount changed — review the margin"
                      : needsReview
                        ? "Review required before approval"
                        : "Pricing engine margin check passed"}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-subtle)]">
                    Reported margin: {breakdown.gross_margin_percentage}% ·{" "}
                    {money(breakdown.gross_margin_amount)}. This check applies
                    to the rate returned by the engine.
                  </p>
                  {preview && (
                    <p className="mt-2 text-xs font-medium text-[var(--text-secondary)]">
                      {changed
                        ? "After proposed discount"
                        : "Quoted price less vendor cost"}
                      : {money(preview.margin)}
                      {preview.percentage !== null
                        ? ` (${preview.percentage.toFixed(1)}%)`
                        : ""}
                      .{" "}
                      {changed &&
                        "Estimate only; approval has not been rechecked."}
                    </p>
                  )}
                </div>
              </div>
              {!!breakdown.reference_rates?.length && (
                <section>
                  <h3 className="mb-2 text-sm font-semibold text-[var(--text-primary)]">
                    Market reference
                  </h3>
                  <dl className="space-y-2">
                    {breakdown.reference_rates.map((rate, index) => (
                      <div
                        key={`${rate.provider}-${index}`}
                        className="flex justify-between gap-3 text-xs"
                      >
                        <dt className="text-[var(--text-subtle)]">
                          {rate.provider} · {rate.estimated_days}
                        </dt>
                        <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                          {quoteMoney(rate.rate, rate.currency)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}
              <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                Review notes
                <textarea
                  rows={2}
                  value={notes}
                  disabled={busy || booked}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Pricing context, customer requests or approval notes"
                  className={crmFormControlClass}
                />
              </label>
              {error && (
                <p
                  role="alert"
                  className="rounded-lg bg-red-50 p-3 text-[13px] text-red-800 dark:bg-red-500/10 dark:text-red-300"
                >
                  {error}
                </p>
              )}
              {booked ? (
                <p className="flex items-center gap-2 text-[13px] font-medium text-emerald-700 dark:text-emerald-300">
                  <PackageCheck size={16} aria-hidden="true" />
                  Shipment #{quote.converted_shipment_id} has been created.
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-soft)] pt-4">
                  <Button
                    variant="ghost"
                    className="btn-compact text-red-700 dark:text-red-300"
                    disabled={
                      busy || !validDiscount || quote.status === "rejected"
                    }
                    onClick={() => void submit("rejected")}
                  >
                    Reject
                  </Button>
                  <div className="flex flex-1 flex-wrap justify-end gap-2">
                    <Button
                      variant="outline"
                      className="btn-compact"
                      disabled={busy || !validDiscount}
                      onClick={() => void submit(quote.status)}
                    >
                      Save changes
                    </Button>
                    {quote.status !== "sent" && quote.status !== "accepted" && (
                      <Button
                        className="btn-compact"
                        disabled={busy || !validDiscount}
                        onClick={() => void submit("sent")}
                      >
                        <Send size={14} aria-hidden="true" />
                        Approve & send
                      </Button>
                    )}
                    <Button
                      variant={
                        quote.status === "sent" || quote.status === "accepted"
                          ? "primary"
                          : "outline"
                      }
                      className="btn-compact"
                      disabled={busy || !validDiscount}
                      onClick={() => void submit(quote.status, true)}
                    >
                      <PackageCheck size={14} aria-hidden="true" />
                      Accept & book
                    </Button>
                  </div>
                  {busy && (
                    <p
                      role="status"
                      className="w-full text-right text-xs text-[var(--text-subtle)]"
                    >
                      Saving quotation…
                    </p>
                  )}
                </div>
              )}
            </>
          )
        )}
      </div>
    </CrmDialogFrame>
  );
}
