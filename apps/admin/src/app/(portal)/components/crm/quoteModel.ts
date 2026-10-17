import type { CRMLead, CRMQuotation, QuotationBreakdown } from "@/lib/api";
import { parseCrmDate } from "./crmDates";

export const QUOTE_STATES = [
  { key: "requested", label: "Awaiting review", tone: "amber" },
  { key: "sent", label: "Sent", tone: "sky" },
  { key: "accepted", label: "Accepted", tone: "brand" },
  { key: "booked", label: "Booked", tone: "brand" },
  { key: "rejected", label: "Rejected", tone: "red" },
  { key: "draft", label: "Draft", tone: "slate" },
  { key: "cancelled", label: "Cancelled", tone: "slate" },
  { key: "expired", label: "Expired", tone: "slate" },
] as const;
export type QuoteBucket = "all" | (typeof QUOTE_STATES)[number]["key"];
export type QuoteSort = "newest" | "oldest";

// Acceptance and shipment creation are separate API operations.
export const quoteState = (quote: CRMQuotation) =>
  quote.converted_shipment_id ? "booked" : quote.status.toLowerCase();
export const quoteStatus = (quote: CRMQuotation) =>
  QUOTE_STATES.find((state) => state.key === quoteState(quote)) ?? {
    key: quote.status,
    label: quote.status.replaceAll("_", " "),
    tone: "slate" as const,
  };

export function filterQuotes(
  quotes: CRMQuotation[],
  bucket: QuoteBucket,
  search: string,
  courier: string,
  sort: QuoteSort,
  leads: CRMLead[],
) {
  const names = new Map(
    leads.map((lead) => [
      lead.id,
      `${lead.full_name} ${lead.company_name ?? ""}`,
    ]),
  );
  const query = search.trim().toLowerCase();
  return quotes
    .filter(
      (quote) =>
        (bucket === "all" || quoteState(quote) === bucket) &&
        (!courier || quote.courier_name === courier) &&
        (!query ||
          [
            quote.quote_number,
            quote.destination_country,
            quote.courier_name,
            quote.service_name,
            quote.lead_id ? names.get(quote.lead_id) : "",
          ]
            .join(" ")
            .toLowerCase()
            .includes(query)),
    )
    .sort((a, b) => {
      const difference =
        parseCrmDate(a.created_at).getTime() -
        parseCrmDate(b.created_at).getTime();
      return (sort === "oldest" ? difference : -difference) || b.id - a.id;
    });
}

export const quoteMoney = (amount: number, currency = "INR") =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
export const quoteDate = (raw: string) =>
  parseCrmDate(raw).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export function openQuoteValues(quotes: CRMQuotation[]) {
  const totals = new Map<string, number>();
  quotes
    .filter((quote) =>
      ["requested", "sent", "accepted", "draft"].includes(quoteState(quote)),
    )
    .forEach((quote) =>
      totals.set(
        quote.currency,
        (totals.get(quote.currency) ?? 0) + quote.final_total,
      ),
    );
  return [...totals].map(([currency, total]) => quoteMoney(total, currency));
}

export function quotePricePreview(
  breakdown: QuotationBreakdown,
  discount: number,
) {
  const total = Math.max(0, breakdown.subtotal_before_discount - discount);
  const margin = total - breakdown.total_vendor_cost;
  return {
    total,
    margin,
    percentage: total > 0 ? (margin / total) * 100 : null,
  };
}

export interface QuoteFormValues {
  lead_id?: number;
  destination_country: string;
  actual_weight: string;
  length: string;
  width: string;
  height: string;
  category: string;
  courier_name: string;
  discount_amount: string;
  status: string;
  notes: string;
}
export const quoteForm = (
  quote?: CRMQuotation,
  leadId?: number,
): QuoteFormValues => ({
  lead_id: quote?.lead_id ?? leadId,
  destination_country: quote?.destination_country ?? "United States",
  actual_weight: quote ? String(quote.actual_weight) : "",
  length: quote ? String(quote.length) : "",
  width: quote ? String(quote.width) : "",
  height: quote ? String(quote.height) : "",
  category: quote?.category ?? "Document & Parcels",
  courier_name: quote?.courier_name ?? "DHL",
  discount_amount: String(quote?.discount_amount ?? 0),
  status: quote?.status ?? "requested",
  notes: quote?.notes ?? "",
});
export function quotePayload(values: QuoteFormValues) {
  return {
    ...values,
    actual_weight: Number(values.actual_weight),
    length: Number(values.length),
    width: Number(values.width),
    height: Number(values.height),
    discount_amount: Number(values.discount_amount),
  };
}

export interface QuoteBookingValues {
  sender_name: string;
  sender_phone: string;
  sender_address: string;
  sender_city: string;
  sender_state: string;
  sender_pincode: string;
  receiver_name: string;
  receiver_phone: string;
  receiver_address: string;
  receiver_city: string;
  receiver_country: string;
  payment_mode: "cash_on_pickup";
}
export const quoteBookingForm = (quote: CRMQuotation): QuoteBookingValues => ({
  sender_name: "",
  sender_phone: "",
  sender_address: "",
  sender_city: "",
  sender_state: "",
  sender_pincode: "",
  receiver_name: "",
  receiver_phone: "",
  receiver_address: "",
  receiver_city: "",
  receiver_country: quote.destination_country,
  payment_mode: "cash_on_pickup",
});
