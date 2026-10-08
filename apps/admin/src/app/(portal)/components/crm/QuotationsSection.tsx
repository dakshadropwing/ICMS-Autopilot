"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Plus, RefreshCw, X } from "lucide-react";
import { Button } from "@uniex/shared-ui";
import { crmApi, type CRMLead, type CRMQuotation } from "@/lib/api";
import { PanelError } from "./CrmDashboardPanels";
import { leadErrorMessage } from "./leadModel";
import {
  QuoteBookingDialog,
  QuoteDeleteDialog,
  QuoteFormDialog,
} from "./QuotationDialogs";
import QuotationReview from "./QuotationReview";
import QuotationsWorkspace, { QuotationsSkeleton } from "./QuotationsWorkspace";
import { quotePayload, type QuoteFormValues } from "./quoteModel";

export default function QuotationsSection({
  initialLead,
}: {
  initialLead?: CRMLead | null;
}) {
  const params = useSearchParams();
  const queryLead = Number(params.get("leadId"));
  const leadId =
    initialLead?.id ??
    (Number.isSafeInteger(queryLead) && queryLead > 0 ? queryLead : undefined);
  const [quotes, setQuotes] = useState<CRMQuotation[]>([]);
  const [leads, setLeads] = useState<CRMLead[] | null>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [success, setSuccess] = useState("");
  const [creating, setCreating] = useState(
    () => params.get("action") === "new",
  );
  const [editing, setEditing] = useState<CRMQuotation | null>(null);
  const [reviewing, setReviewing] = useState<CRMQuotation | null>(null);
  const [booking, setBooking] = useState<CRMQuotation | null>(null);
  const [deleting, setDeleting] = useState<CRMQuotation | null>(null);
  const request = useRef(0);
  const action = params.get("action");
  const actionKey = `${action ?? ""}:${leadId ?? ""}`;
  const [previousAction, setPreviousAction] = useState(actionKey);
  if (previousAction !== actionKey) {
    setPreviousAction(actionKey);
    setCreating(action === "new");
  }
  const load = useCallback(() => {
    const version = ++request.current;
    return Promise.allSettled([
      crmApi.listQuotes(initialLead?.id),
      crmApi.listLeads(),
    ]).then(([quoteResult, leadResult]) => {
      if (version !== request.current) return;
      if (quoteResult.status === "fulfilled") {
        setQuotes(quoteResult.value);
        setLoadError("");
      } else
        setLoadError(
          leadErrorMessage(
            quoteResult.reason,
            "Could not load quotations. Try again.",
          ),
        );
      if (leadResult.status === "fulfilled") {
        setLeads(leadResult.value);
        setLookupError("");
      } else {
        setLeads(null);
        setLookupError(
          "Lead names are unavailable. You can still review your quotations.",
        );
      }
      setLoading(false);
      setRefreshing(false);
    });
  }, [initialLead?.id]);
  useEffect(() => {
    void load();
    return () => {
      request.current += 1;
    };
  }, [load]);
  const refresh = () => {
    setRefreshing(true);
    void load();
  };
  const replace = (quote: CRMQuotation) => {
    request.current += 1;
    setRefreshing(false);
    setLoading(false);
    setQuotes((current) =>
      current.map((item) => (item.id === quote.id ? quote : item)),
    );
  };
  const save = async (values: QuoteFormValues) => {
    const { lead_id, status, ...details } = quotePayload(values);
    if (editing) {
      const updated = await crmApi.updateQuote(editing.id, {
        ...details,
        status,
      });
      replace(updated);
      setSuccess(`Quotation ${updated.quote_number} updated.`);
    } else {
      const created = await crmApi.createQuote({ ...details, lead_id });
      request.current += 1;
      setRefreshing(false);
      setLoading(false);
      setQuotes((current) => [created, ...current]);
      setSuccess(`Quotation ${created.quote_number} created.`);
    }
  };
  return (
    <div className="crm-smooth flex min-w-0 flex-col gap-6 sm:-m-4 lg:-m-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            Quotations
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Review the numbers. Send with confidence. Turn quotes into bookings.
          </p>
          {initialLead && (
            <p className="mt-2 text-xs font-medium text-violet-700 dark:text-violet-300">
              Quotations for {initialLead.full_name}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="btn-compact"
            disabled={refreshing}
            onClick={refresh}
          >
            <RefreshCw
              size={14}
              aria-hidden="true"
              className={
                refreshing ? "animate-spin motion-reduce:animate-none" : ""
              }
            />
            Refresh
          </Button>
          <Button
            className="btn-compact order-first sm:order-last"
            onClick={() => setCreating(true)}
          >
            <Plus size={14} aria-hidden="true" />
            New quotation
          </Button>
        </div>
      </header>
      {success && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 p-3 text-[13px] text-emerald-800 dark:text-emerald-300"
        >
          <CheckCircle2
            size={16}
            aria-hidden="true"
            className="mt-0.5 shrink-0"
          />
          <span className="flex-1">{success}</span>
          <button
            type="button"
            aria-label="Dismiss success message"
            onClick={() => setSuccess("")}
            className="rounded-md p-1"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      {loadError && <PanelError message={loadError} onRetry={refresh} />}
      {lookupError && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300"
        >
          <p>{lookupError}</p>
          <button
            type="button"
            className="rounded-md font-medium underline"
            onClick={refresh}
          >
            Retry lead lookup
          </button>
        </div>
      )}
      {loading ? (
        <QuotationsSkeleton />
      ) : (
        (!loadError || quotes.length > 0) && (
          <QuotationsWorkspace
            quotes={quotes}
            leads={leads ?? []}
            onReview={setReviewing}
            onCreate={() => setCreating(true)}
            onEdit={setEditing}
            onDelete={setDeleting}
          />
        )
      )}
      {(creating || editing) && (
        <QuoteFormDialog
          key={editing?.id ?? `new-${leadId ?? ""}`}
          quote={editing ?? undefined}
          leads={leads}
          leadId={leadId}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={save}
        />
      )}
      {reviewing && (
        <QuotationReview
          key={reviewing.id}
          quote={reviewing}
          onClose={() => setReviewing(null)}
          onSave={async (status, discount_amount, notes) => {
            const updated = await crmApi.updateQuoteStatus(reviewing.id, {
              status,
              discount_amount,
              notes,
            });
            replace(updated);
            setSuccess(
              `Quotation ${updated.quote_number} ${status === "sent" && reviewing.status !== "sent" ? "approved and marked as sent" : "updated"}.`,
            );
            return updated;
          }}
          onBook={(quote) => {
            setReviewing(null);
            setBooking(quote);
          }}
        />
      )}
      {booking && (
        <QuoteBookingDialog
          quote={booking}
          onClose={() => setBooking(null)}
          onBook={async (values) => {
            const result = await crmApi.acceptQuote(booking.id, values);
            replace({
              ...booking,
              status: "accepted",
              converted_shipment_id: result.shipment_id,
            });
            setSuccess(
              `Shipment ${result.booking_number} created from ${booking.quote_number}.`,
            );
          }}
        />
      )}
      {deleting && (
        <QuoteDeleteDialog
          quote={deleting}
          onClose={() => setDeleting(null)}
          onDelete={async () => {
            await crmApi.deleteQuote(deleting.id);
            request.current += 1;
            setRefreshing(false);
            setQuotes((current) =>
              current.filter((quote) => quote.id !== deleting.id),
            );
            setSuccess(`Quotation ${deleting.quote_number} deleted.`);
          }}
        />
      )}
    </div>
  );
}
