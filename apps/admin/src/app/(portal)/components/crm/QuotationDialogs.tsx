"use client";

import { useState } from "react";
import { Button } from "@uniex/shared-ui";
import type { CRMLead, CRMQuotation } from "@/lib/api";
import { CANONICAL_COUNTRIES } from "@/lib/countries";
import {
  validateFullName,
  validatePhone,
  validatePincode,
  validateRequiredText,
} from "@/lib/validation";
import CrmDialogFrame, { crmFormControlClass } from "./CrmDialogFrame";
import { leadErrorMessage } from "./leadModel";
import {
  QUOTE_STATES,
  quoteBookingForm,
  quoteForm,
  quoteMoney,
  type QuoteBookingValues,
  type QuoteFormValues,
} from "./quoteModel";

const labelClass =
  "flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]";
export function QuoteFormDialog({
  quote,
  leads,
  leadId,
  onClose,
  onSave,
}: {
  quote?: CRMQuotation;
  leads: CRMLead[] | null;
  leadId?: number;
  onClose: () => void;
  onSave: (values: QuoteFormValues) => Promise<void>;
}) {
  const [values, setValues] = useState(() => quoteForm(quote, leadId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof QuoteFormValues>(
    key: K,
    value: QuoteFormValues[K],
  ) => setValues((current) => ({ ...current, [key]: value }));
  const countries = [
    ...new Set([
      values.destination_country,
      ...CANONICAL_COUNTRIES.map((country) => country.name),
    ]),
  ];
  const carriers = [
    ...new Set([
      values.courier_name,
      "DHL",
      "FedEx",
      "UPS",
      "Aramex",
      "Self Network",
    ]),
  ];
  return (
    <CrmDialogFrame
      title={quote ? "Edit quotation" : "New quotation"}
      subtitle={
        quote
          ? `${quote.quote_number} · Update shipment details and pricing.`
          : "Choose a lead and shipment details. The rate engine calculates the price."
      }
      tone="orange"
      busy={busy}
      onClose={onClose}
    >
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onSave(values);
            onClose();
          } catch (failure) {
            setError(
              leadErrorMessage(
                failure,
                "Could not save the quotation. Try again.",
              ),
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-[13px] text-red-800 dark:bg-red-500/10 dark:text-red-300"
          >
            {error}
          </p>
        )}
        <fieldset
          disabled={busy}
          className="grid min-w-0 grid-cols-1 gap-4 @sm:grid-cols-2"
        >
          {!quote ? (
            <label className={`${labelClass} col-span-full`}>
              Related lead (optional)
              <select
                value={values.lead_id ?? ""}
                disabled={leads === null}
                onChange={(event) =>
                  set(
                    "lead_id",
                    event.target.value ? Number(event.target.value) : undefined,
                  )
                }
                className={crmFormControlClass}
              >
                <option value="">Standalone quotation</option>
                {values.lead_id &&
                  !leads?.some((lead) => lead.id === values.lead_id) && (
                    <option value={values.lead_id}>
                      Lead #{values.lead_id}
                    </option>
                  )}
                {leads?.map((lead) => (
                  <option key={lead.id} value={lead.id}>
                    {lead.full_name}
                    {lead.company_name ? ` · ${lead.company_name}` : ""}
                  </option>
                ))}
              </select>
              {leads === null && (
                <span className="text-[var(--text-subtle)]">
                  Lead lookup is unavailable.{" "}
                  {values.lead_id
                    ? "The linked lead will be retained."
                    : "You can create a standalone quotation."}
                </span>
              )}
            </label>
          ) : (
            <p className="col-span-full text-xs text-[var(--text-subtle)]">
              {quote.lead_id
                ? `Linked lead: ${leads?.find((lead) => lead.id === quote.lead_id)?.full_name ?? `#${quote.lead_id}`}`
                : "Standalone quotation"}{" "}
              · Lead association is retained.
            </p>
          )}
          <label className={labelClass}>
            Destination country
            <select
              required
              value={values.destination_country}
              onChange={(event) =>
                set("destination_country", event.target.value)
              }
              className={crmFormControlClass}
            >
              {countries.map((country) => (
                <option key={country}>{country}</option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Preferred carrier
            <select
              value={values.courier_name}
              onChange={(event) => set("courier_name", event.target.value)}
              className={crmFormControlClass}
            >
              {carriers.map((carrier) => (
                <option key={carrier}>{carrier}</option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Actual weight (kg)
            <input
              required
              type="number"
              min="0.1"
              max="500"
              step="any"
              value={values.actual_weight}
              onChange={(event) => set("actual_weight", event.target.value)}
              placeholder="e.g. 2.5"
              className={crmFormControlClass}
            />
          </label>
          <label className={labelClass}>
            Shipment category
            <select
              value={values.category}
              onChange={(event) => set("category", event.target.value)}
              className={crmFormControlClass}
            >
              {[
                ...new Set([
                  values.category,
                  "Document & Parcels",
                  "Food Items & Medicine",
                  "Commercial Goods",
                  "Baggage & Relocation",
                  "Luxury & Electronics",
                ]),
              ].map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </label>
          <div className="col-span-full grid grid-cols-3 gap-3">
            {(["length", "width", "height"] as const).map((dimension) => (
              <label key={dimension} className={labelClass}>
                <span className="capitalize">{dimension} (cm)</span>
                <input
                  required
                  type="number"
                  min="1"
                  max="300"
                  step="any"
                  value={values[dimension]}
                  onChange={(event) => set(dimension, event.target.value)}
                  className={`${crmFormControlClass} w-full`}
                />
              </label>
            ))}
          </div>
          <label className={labelClass}>
            Discount ({quote?.currency ?? "INR"})
            <input
              required
              type="number"
              min="0"
              step="0.01"
              value={values.discount_amount}
              onChange={(event) => set("discount_amount", event.target.value)}
              className={crmFormControlClass}
            />
          </label>
          {quote && (
            <label className={labelClass}>
              Status
              <select
                value={values.status}
                onChange={(event) => set("status", event.target.value)}
                className={crmFormControlClass}
              >
                {!QUOTE_STATES.some((state) => state.key === values.status) && (
                  <option value={values.status}>{values.status}</option>
                )}
                {QUOTE_STATES.filter((state) => state.key !== "booked").map(
                  (state) => (
                    <option key={state.key} value={state.key}>
                      {state.label}
                    </option>
                  ),
                )}
              </select>
            </label>
          )}
          <label className={`${labelClass} col-span-full`}>
            Notes
            <textarea
              rows={3}
              value={values.notes}
              onChange={(event) => set("notes", event.target.value)}
              placeholder="Customer requirements or pricing context"
              className={crmFormControlClass}
            />
          </label>
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-soft)] pt-4">
          <Button
            variant="outline"
            className="btn-compact"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" className="btn-compact" loading={busy}>
            {busy
              ? "Calculating…"
              : quote
                ? "Save quotation"
                : "Generate quotation"}
          </Button>
        </div>
      </form>
    </CrmDialogFrame>
  );
}

export function QuoteDeleteDialog({
  quote,
  onClose,
  onDelete,
}: {
  quote: CRMQuotation;
  onClose: () => void;
  onDelete: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <CrmDialogFrame
      title="Delete quotation"
      subtitle={quote.quote_number}
      tone="red"
      busy={busy}
      onClose={onClose}
    >
      <p className="text-sm text-[var(--text-secondary)]">
        Delete this quotation to {quote.destination_country}? This cannot be
        undone.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button
          variant="outline"
          className="btn-compact"
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          variant="danger"
          className="btn-compact"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await onDelete();
              onClose();
            } catch (failure) {
              setError(
                leadErrorMessage(
                  failure,
                  "Could not delete the quotation. Try again.",
                ),
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Deleting…" : "Delete quotation"}
        </Button>
      </div>
    </CrmDialogFrame>
  );
}

export function QuoteBookingDialog({
  quote,
  onClose,
  onBook,
}: {
  quote: CRMQuotation;
  onClose: () => void;
  onBook: (values: QuoteBookingValues) => Promise<void>;
}) {
  const [values, setValues] = useState(() => quoteBookingForm(quote));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<
    Partial<Record<keyof QuoteBookingValues, string>>
  >({});
  const fields: {
    key: keyof QuoteBookingValues;
    label: string;
    wide?: boolean;
    tel?: boolean;
  }[] = [
    { key: "sender_name", label: "Sender name" },
    { key: "sender_phone", label: "Sender phone", tel: true },
    { key: "sender_address", label: "Sender address", wide: true },
    { key: "sender_city", label: "Sender city" },
    { key: "sender_state", label: "Sender state" },
    { key: "sender_pincode", label: "Sender PIN code" },
    { key: "receiver_name", label: "Receiver name" },
    { key: "receiver_phone", label: "Receiver phone", tel: true },
    { key: "receiver_address", label: "Receiver address", wide: true },
    { key: "receiver_city", label: "Receiver city" },
  ];
  return (
    <CrmDialogFrame
      title="Confirm & book shipment"
      subtitle={`${quote.quote_number} · ${quote.destination_country} · ${quoteMoney(quote.final_total, quote.currency)}`}
      tone="brand"
      wide
      busy={busy}
      onClose={onClose}
    >
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const invalid: typeof errors = {};
          fields.forEach((field) => {
            const value = values[field.key];
            const result = field.key.endsWith("_name")
              ? validateFullName(value, field.label)
              : field.tel
                ? validatePhone(
                    value,
                    true,
                    field.key === "sender_phone"
                      ? "India"
                      : quote.destination_country,
                  )
                : field.key === "sender_pincode"
                  ? validatePincode(value, true)
                  : validateRequiredText(
                      value,
                      field.label,
                      field.wide ? 5 : 2,
                    );
            if (!result.valid) invalid[field.key] = result.message;
          });
          setErrors(invalid);
          if (Object.keys(invalid).length) {
            setError("Check the highlighted sender and receiver details.");
            return;
          }
          setBusy(true);
          setError("");
          try {
            await onBook(values);
            onClose();
          } catch (failure) {
            setError(
              leadErrorMessage(
                failure,
                "Could not book this quotation. Try again.",
              ),
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="rounded-lg bg-emerald-50 p-3 text-[13px] text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
          Payment will be collected as cash on pickup. Confirm both addresses
          before creating the shipment.
        </p>
        {error && (
          <p
            role="alert"
            className="text-[13px] text-red-700 dark:text-red-300"
          >
            {error}
          </p>
        )}
        <div className="grid grid-cols-1 gap-6 @2xl:grid-cols-2">
          {(["sender", "receiver"] as const).map((party) => (
            <fieldset
              key={party}
              disabled={busy}
              className="grid min-w-0 grid-cols-1 gap-3"
            >
              <legend className="mb-3 text-sm font-semibold capitalize text-[var(--text-primary)]">
                {party} details
              </legend>
              {fields
                .filter((field) => field.key.startsWith(party))
                .map((field) => (
                  <label key={field.key} className={labelClass}>
                    {field.label}
                    <input
                      required
                      type={field.tel ? "tel" : "text"}
                      value={values[field.key]}
                      onChange={(event) =>
                        setValues((current) => ({
                          ...current,
                          [field.key]: event.target.value,
                        }))
                      }
                      aria-invalid={!!errors[field.key]}
                      aria-describedby={
                        errors[field.key]
                          ? `quote-book-${field.key}`
                          : undefined
                      }
                      className={crmFormControlClass}
                    />
                    {errors[field.key] && (
                      <span
                        id={`quote-book-${field.key}`}
                        className="text-red-700 dark:text-red-300"
                      >
                        {errors[field.key]}
                      </span>
                    )}
                  </label>
                ))}
              {party === "receiver" && (
                <p className="text-xs text-[var(--text-subtle)]">
                  Country:{" "}
                  <span className="font-medium text-[var(--text-primary)]">
                    {quote.destination_country}
                  </span>
                </p>
              )}
            </fieldset>
          ))}
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--border-soft)] pt-4">
          <Button
            variant="outline"
            className="btn-compact"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" className="btn-compact" loading={busy}>
            {busy ? "Creating shipment…" : "Accept & book"}
          </Button>
        </div>
      </form>
    </CrmDialogFrame>
  );
}
