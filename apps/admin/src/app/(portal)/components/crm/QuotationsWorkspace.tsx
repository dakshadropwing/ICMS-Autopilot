"use client";

import { useState } from "react";
import {
  ArrowRight,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  FileText,
  Inbox,
  Pencil,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { Button, cn } from "@uniex/shared-ui";
import type { CRMLead, CRMQuotation } from "@/lib/api";
import {
  FilterChip,
  IconChip,
  PanelEmpty,
  Tag,
  TONES,
} from "./CrmDashboardPanels";
import { crmFormControlClass } from "./CrmDialogFrame";
import {
  filterQuotes,
  openQuoteValues,
  QUOTE_STATES,
  quoteDate,
  quoteMoney,
  quoteState,
  quoteStatus,
  type QuoteBucket,
  type QuoteSort,
} from "./quoteModel";

export function QuotationsSkeleton() {
  return (
    <div aria-busy="true" className="space-y-6">
      <span role="status" className="sr-only">
        Loading quotations
      </span>
      <div className="skeleton h-32 rounded-xl" />
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
        <div className="skeleton mb-6 h-20 rounded-lg" />
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="skeleton mb-3 h-16 rounded-lg" />
        ))}
      </div>
    </div>
  );
}

export default function QuotationsWorkspace({
  quotes,
  leads,
  onReview,
  onCreate,
  onEdit,
  onDelete,
}: {
  quotes: CRMQuotation[];
  leads: CRMLead[];
  onReview: (quote: CRMQuotation) => void;
  onCreate: () => void;
  onEdit: (quote: CRMQuotation) => void;
  onDelete: (quote: CRMQuotation) => void;
}) {
  const [bucket, setBucket] = useState<QuoteBucket>("all");
  const [search, setSearch] = useState("");
  const [courier, setCourier] = useState("");
  const [sort, setSort] = useState<QuoteSort>("newest");
  const [page, setPage] = useState(1);
  const count = (key: string) =>
    quotes.filter((quote) => quoteState(quote) === key).length;
  const visible = filterQuotes(quotes, bucket, search, courier, sort, leads);
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * pageSize;
  const leadNames = new Map(leads.map((lead) => [lead.id, lead.full_name]));
  const values = openQuoteValues(quotes);
  const filtered = bucket !== "all" || !!search || !!courier;
  const selectBucket = (next: QuoteBucket) => {
    setBucket(next);
    setPage(1);
  };
  const clear = () => {
    selectBucket("all");
    setSearch("");
    setCourier("");
  };
  const queues = [
    {
      key: "requested",
      title: "Awaiting review",
      note: "Check rates & margin",
      icon: Inbox,
      tone: "amber",
    },
    {
      key: "sent",
      title: "With customers",
      note: "Follow up on sent quotes",
      icon: Send,
      tone: "sky",
    },
    {
      key: "booked",
      title: "Converted to bookings",
      note: "Ready for operations",
      icon: CheckCheck,
      tone: "brand",
    },
  ] as const;

  return (
    <div className="@container flex min-w-0 flex-col gap-6">
      <section
        aria-label="Quotation review desk"
        className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] px-4 py-3">
          <h2 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
            Review desk
          </h2>
          <p className="text-xs text-[var(--text-subtle)]">
            Open quote value{" "}
            <span className="ml-1 font-semibold tabular-nums text-[var(--text-primary)]">
              {values.join(" · ") || "—"}
            </span>
          </p>
        </div>
        <ul className="grid grid-cols-1 divide-y divide-[var(--border-soft)] @2xl:grid-cols-3 @2xl:divide-x @2xl:divide-y-0">
          {queues.map((queue) => (
            <li key={queue.key}>
              <button
                type="button"
                aria-pressed={bucket === queue.key}
                onClick={() => selectBucket(queue.key)}
                className={cn(
                  "group flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-[var(--bg-hover)]",
                  bucket === queue.key && TONES[queue.tone].tint,
                )}
              >
                <IconChip icon={queue.icon} tone={queue.tone} />
                <div className="min-w-0 flex-1">
                  <span className="block text-xs font-medium text-[var(--text-secondary)]">
                    {queue.title}
                  </span>
                  <span className="mt-1 block text-xs text-[var(--text-subtle)]">
                    {queue.note}
                  </span>
                </div>
                <span className="text-2xl font-semibold tabular-nums tracking-tight text-[var(--text-primary)]">
                  {count(queue.key)}
                </span>
                <ChevronRight
                  size={14}
                  aria-hidden="true"
                  className="text-[var(--text-subtle)]"
                />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-label="Quotation register"
        className="min-w-0 overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)]"
      >
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-100 bg-orange-50 px-4 py-3 dark:border-orange-400/15 dark:bg-orange-500/10">
          <div className="flex items-center gap-2.5">
            <IconChip icon={FileText} tone="orange" />
            <h2 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
              Quotation register
            </h2>
          </div>
          <p
            aria-live="polite"
            className="text-xs tabular-nums text-[var(--text-subtle)]"
          >
            {visible.length} of {quotes.length} quotations
          </p>
        </header>
        <div className="space-y-3 border-b border-[var(--border-soft)] p-4">
          <div className="flex flex-wrap gap-2">
            <FilterChip
              active={bucket === "all"}
              tone="orange"
              onClick={() => selectBucket("all")}
            >
              All <span className="tabular-nums">{quotes.length}</span>
            </FilterChip>
            {QUOTE_STATES.filter(
              (state) =>
                [
                  "requested",
                  "sent",
                  "accepted",
                  "booked",
                  "rejected",
                ].includes(state.key) || count(state.key) > 0,
            ).map((state) => (
              <FilterChip
                key={state.key}
                active={bucket === state.key}
                tone={state.tone}
                onClick={() => selectBucket(state.key)}
              >
                {state.label}{" "}
                <span className="tabular-nums">{count(state.key)}</span>
              </FilterChip>
            ))}
          </div>
          <div className="flex flex-col gap-2 @2xl:flex-row">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search quotations</span>
              <Search
                size={15}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-2.5 text-[var(--text-subtle)]"
              />
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Search quote, lead, destination or carrier"
                className={cn(crmFormControlClass, "w-full pl-9")}
              />
            </label>
            <div className="flex min-w-0 gap-2">
              <select
                aria-label="Filter by carrier"
                value={courier}
                onChange={(event) => {
                  setCourier(event.target.value);
                  setPage(1);
                }}
                className={cn(crmFormControlClass, "w-1/2 @2xl:w-40")}
              >
                <option value="">All carriers</option>
                {[
                  ...new Set(
                    quotes
                      .map((quote) => quote.courier_name)
                      .filter((name): name is string => !!name),
                  ),
                ]
                  .sort()
                  .map((name) => (
                    <option key={name}>{name}</option>
                  ))}
              </select>
              <select
                aria-label="Sort quotations"
                value={sort}
                onChange={(event) => {
                  setSort(
                    event.target.value === "oldest" ? "oldest" : "newest",
                  );
                  setPage(1);
                }}
                className={cn(crmFormControlClass, "w-1/2 @2xl:w-36")}
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </div>
          </div>
          {filtered && (
            <button
              type="button"
              onClick={clear}
              className="rounded-md text-xs font-medium text-[var(--brand-hover)] hover:underline dark:text-emerald-300"
            >
              Clear filters
            </button>
          )}
        </div>
        {visible.length ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-[13px]">
                <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Quotation / customer
                    </th>
                    <th scope="col" className="px-3 py-3 font-medium">
                      Route & service
                    </th>
                    <th
                      scope="col"
                      className="hidden px-3 py-3 font-medium @4xl:table-cell"
                    >
                      Status
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-3 text-right font-medium"
                    >
                      Customer total
                    </th>
                    <th scope="col" className="px-4 py-3">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]">
                  {visible.slice(start, start + pageSize).map((quote) => {
                    const status = quoteStatus(quote);
                    const customer = quote.lead_id
                      ? leadNames.get(quote.lead_id) || `Lead #${quote.lead_id}`
                      : quote.customer_id
                        ? `Customer #${quote.customer_id}`
                        : "Standalone quotation";
                    return (
                      <tr
                        key={quote.id}
                        className="align-top hover:bg-[var(--bg-hover)]"
                      >
                        <td className="px-4 py-4">
                          <button
                            type="button"
                            onClick={() => onReview(quote)}
                            className="rounded-md font-semibold text-[var(--text-primary)] hover:text-[var(--brand-hover)] hover:underline dark:hover:text-emerald-300"
                          >
                            {quote.quote_number}
                          </button>
                          <p
                            className="mt-1 max-w-48 truncate text-xs text-[var(--text-subtle)]"
                            title={customer}
                          >
                            {customer}
                          </p>
                          <div className="mt-2 @4xl:hidden">
                            <Tag tone={TONES[status.tone]}>{status.label}</Tag>
                          </div>
                        </td>
                        <td className="px-3 py-4">
                          <p className="font-medium text-[var(--text-primary)]">
                            {quote.destination_country}
                          </p>
                          <p className="mt-1 text-xs text-[var(--text-subtle)]">
                            {quote.courier_name || "Carrier pending"} ·{" "}
                            {quote.chargeable_weight} kg
                          </p>
                          <p className="mt-1 hidden text-xs text-[var(--text-subtle)] @3xl:block">
                            {quote.service_name || "Service pending"}
                          </p>
                        </td>
                        <td className="hidden px-3 py-4 @4xl:table-cell">
                          <Tag tone={TONES[status.tone]}>{status.label}</Tag>
                        </td>
                        <td className="whitespace-nowrap px-3 py-4 text-right">
                          <p className="font-semibold tabular-nums text-[var(--text-primary)]">
                            {quoteMoney(quote.final_total, quote.currency)}
                          </p>
                          <p className="mt-1 text-xs text-[var(--text-subtle)]">
                            {quoteDate(quote.created_at)}
                          </p>
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => onReview(quote)}
                              aria-label={`Review ${quote.quote_number}`}
                              className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--brand-hover)] hover:bg-[var(--bg-hover)] dark:text-emerald-300"
                            >
                              Review <ArrowRight size={13} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onEdit(quote)}
                              aria-label={`Edit ${quote.quote_number}`}
                              className="rounded-md p-1.5 text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                            >
                              <Pencil size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDelete(quote)}
                              aria-label={`Delete ${quote.quote_number}`}
                              className="rounded-md p-1.5 text-[var(--text-subtle)] hover:bg-red-50 dark:bg-red-500/15 hover:text-red-700 dark:hover:bg-red-500/10 dark:hover:text-red-300"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <footer className="flex items-center justify-between gap-2 border-t border-[var(--border-soft)] px-4 py-3">
              <p className="text-xs tabular-nums text-[var(--text-subtle)]">
                {start + 1}–{Math.min(start + pageSize, visible.length)} of{" "}
                {visible.length}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  className="btn-compact"
                  aria-label="Previous page"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  <ChevronLeft size={14} />
                </Button>
                <span className="text-xs tabular-nums text-[var(--text-subtle)]">
                  {currentPage} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  className="btn-compact"
                  aria-label="Next page"
                  disabled={currentPage === totalPages}
                  onClick={() => setPage(currentPage + 1)}
                >
                  <ChevronRight size={14} />
                </Button>
              </div>
            </footer>
          </>
        ) : (
          <div className="p-4">
            <PanelEmpty
              icon={FileText}
              tone="orange"
              title={
                quotes.length
                  ? "No quotations match"
                  : "Your quotation desk is ready"
              }
              description={
                quotes.length
                  ? "Try another status, carrier or search term."
                  : "Create a quote, review its pricing and move it toward a booking."
              }
              actionLabel={quotes.length ? "Clear filters" : "Create quotation"}
              onAction={quotes.length ? clear : onCreate}
            />
          </div>
        )}
      </section>
    </div>
  );
}
