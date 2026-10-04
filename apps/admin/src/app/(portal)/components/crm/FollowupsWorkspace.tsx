"use client";

import {
  CalendarClock,
  Check,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Search,
  Trash2,
} from "lucide-react";
import { cn } from "@uniex/shared-ui";
import type { CRMFollowUp } from "@/lib/api";
import {
  FilterChip,
  num,
  Panel,
  PanelEmpty,
  Tag,
  TONES,
  type Tone,
} from "./CrmDashboardPanels";
import { crmFormControlClass } from "./CrmDialogFrame";
import {
  doneToday,
  dueDay,
  followupDate,
  inBucket,
  type FollowupBucket,
} from "./followupModel";

const buckets: { key: FollowupBucket; label: string; tone: Tone }[] = [
  { key: "all", label: "All", tone: "sky" },
  { key: "overdue", label: "Overdue", tone: "red" },
  { key: "today", label: "Today", tone: "amber" },
  { key: "upcoming", label: "Upcoming", tone: "violet" },
  { key: "completed", label: "Completed", tone: "brand" },
  { key: "cancelled", label: "Cancelled", tone: "slate" },
];

export function FollowupsSummary({
  items,
  counts,
  bucket,
  onBucket,
  today,
}: {
  items: CRMFollowUp[];
  counts: Record<FollowupBucket, number>;
  bucket: FollowupBucket;
  onBucket: (bucket: FollowupBucket) => void;
  today: string;
}) {
  const completed = items.filter((item) => doneToday(item, today)).length;
  const next = items
    .filter(
      (item) =>
        item.status !== "completed" &&
        item.status !== "cancelled" &&
        dueDay(item) >= today,
    )
    .sort(
      (a, b) =>
        followupDate(a.due_date).getTime() - followupDate(b.due_date).getTime(),
    )[0];
  const date = new Date(`${today}T12:00:00`).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
  return (
    <div className="@container">
      <section
        aria-label="Daily follow-up briefing"
        className="grid gap-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 @xl:grid-cols-[auto_minmax(0,1fr)]"
      >
        <div className="@xl:border-r @xl:border-[var(--border-default)] @xl:pr-6">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            Today&apos;s agenda
          </p>
          <button
            type="button"
            aria-pressed={bucket === "today"}
            onClick={() => onBucket("today")}
            className="mt-1 rounded-md text-left text-lg font-semibold text-[var(--text-primary)] hover:underline"
          >
            {date}
          </button>
          <p className="mt-1 text-xs text-[var(--text-subtle)]">
            {counts.today} due today · {completed} finished today
          </p>
        </div>
        <div className="flex min-w-0 flex-col justify-between gap-2">
          <button
            type="button"
            aria-pressed={bucket === "overdue"}
            onClick={() => onBucket("overdue")}
            className={cn(
              "self-start rounded-md px-2 py-1 text-xs font-medium",
              counts.overdue
                ? "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300"
                : "bg-[var(--bg-hover)] text-[var(--text-subtle)]",
            )}
          >
            {counts.overdue
              ? `${counts.overdue} overdue · Review missed reminders`
              : "No overdue reminders"}
          </button>
          {next ? (
            <button
              type="button"
              onClick={() =>
                onBucket(dueDay(next) === today ? "today" : "upcoming")
              }
              className="min-w-0 rounded-md text-left hover:bg-[var(--bg-hover)]"
            >
              <span className="text-[11px] text-[var(--text-subtle)]">
                Next reminder ·{" "}
                {dueDay(next) === today
                  ? "Today"
                  : followupDate(next.due_date).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                    })}
                {next.due_time ? ` at ${next.due_time.slice(0, 5)}` : ""}
              </span>
              <span className="mt-0.5 block break-words text-[13px] font-medium text-[var(--text-primary)]">
                {next.title}
              </span>
            </button>
          ) : (
            <p className="text-[13px] text-[var(--text-subtle)]">
              No upcoming reminders. Schedule another conversation when needed.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

export function FollowupsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <span role="status" className="sr-only">
        Loading follow-ups
      </span>
      <div className="@container">
        <div className="skeleton h-44 rounded-xl @xl:h-28" />
      </div>
      <Panel title="Work queue" style="followups">
        <div className="skeleton mb-4 h-10 rounded-lg" />
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton mb-3 h-24 rounded-lg" />
        ))}
      </Panel>
    </div>
  );
}

export function FollowupsWorkspace({
  items,
  allItems,
  counts,
  bucket,
  search,
  type,
  pending,
  errors,
  today,
  onBucket,
  onSearch,
  onType,
  onClear,
  onCreate,
  onToggle,
  onEdit,
  onDelete,
}: {
  items: CRMFollowUp[];
  allItems: CRMFollowUp[];
  counts: Record<FollowupBucket, number>;
  bucket: FollowupBucket;
  search: string;
  type: string;
  pending: Set<number>;
  errors: Record<number, string>;
  today: string;
  onBucket: (bucket: FollowupBucket) => void;
  onSearch: (value: string) => void;
  onType: (value: string) => void;
  onClear: () => void;
  onCreate: () => void;
  onToggle: (item: CRMFollowUp) => void;
  onEdit: (item: CRMFollowUp) => void;
  onDelete: (item: CRMFollowUp) => void;
}) {
  const completed = allItems.filter((item) => doneToday(item, today)).length;
  const total = completed + counts.today + counts.overdue;
  const types = Array.from(new Set(allItems.map((item) => item.type))).sort();
  const filtered = bucket !== "all" || !!search || !!type;
  return (
    <Panel
      title="Work queue"
      style="followups"
      action={
        <span className="text-xs tabular-nums text-[var(--text-subtle)]">
          {num.format(items.length)} shown
        </span>
      }
    >
      <div className="mb-4 flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          {buckets.map((entry) => (
            <FilterChip
              key={entry.key}
              active={bucket === entry.key}
              tone={entry.tone}
              onClick={() => onBucket(entry.key)}
            >
              {entry.label}
              <span className="tabular-nums">
                {num.format(counts[entry.key])}
              </span>
            </FilterChip>
          ))}
        </div>
        <div className="flex flex-col gap-2 @lg:flex-row">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search follow-ups</span>
            <Search
              size={15}
              aria-hidden="true"
              className="absolute left-3 top-2.5 text-[var(--text-subtle)]"
            />
            <input
              className={cn(crmFormControlClass, "w-full pl-9")}
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              placeholder="Search purpose, lead, owner or notes…"
            />
          </label>
          <label>
            <span className="sr-only">Filter by type</span>
            <select
              className={cn(crmFormControlClass, "w-full @lg:w-44")}
              aria-label="Filter by type"
              value={type}
              onChange={(e) => onType(e.target.value)}
            >
              <option value="">All types</option>
              {types.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          {filtered && (
            <button
              type="button"
              onClick={onClear}
              className="rounded-md px-2 text-xs font-medium text-[var(--text-subtle)] hover:bg-[var(--bg-hover)]"
            >
              Clear filters
            </button>
          )}
        </div>
        <div className="flex items-center gap-3">
          <div
            role="progressbar"
            aria-label="Today's follow-up progress"
            aria-valuemin={0}
            aria-valuemax={Math.max(total, 1)}
            aria-valuenow={completed}
            aria-valuetext={`${completed} of ${total} done today`}
            className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-[var(--border-soft)]"
          >
            <div
              className="h-full rounded-full bg-[var(--brand-primary)] transition-[width] motion-reduce:transition-none"
              style={{ width: `${total ? (completed / total) * 100 : 0}%` }}
            />
          </div>
          <span className="text-xs tabular-nums text-[var(--text-subtle)]">
            {completed} of {total} done today
          </span>
        </div>
      </div>
      {items.length === 0 ? (
        <PanelEmpty
          icon={CalendarClock}
          tone="amber"
          title={
            allItems.length
              ? "No matching follow-ups"
              : "No follow-ups scheduled"
          }
          description={
            allItems.length
              ? "Change the queue or filters to find another reminder."
              : "Schedule a call, meeting or reminder to keep your next steps on track."
          }
          actionLabel={allItems.length ? "Reset view" : "Schedule follow-up"}
          onAction={allItems.length ? onClear : onCreate}
        />
      ) : (
        <ul className="divide-y divide-[var(--border-soft)]">
          {items.map((item) => {
            const done = item.status === "completed";
            const cancelled = item.status === "cancelled";
            const overdue = inBucket(item, "overdue", today);
            const busy = pending.has(item.id);
            const tone: Tone =
              item.type === "Call"
                ? "sky"
                : item.type === "WhatsApp"
                  ? "brand"
                  : item.type === "Email"
                    ? "violet"
                    : item.type === "Meeting"
                      ? "amber"
                      : "slate";
            const TypeIcon =
              item.type === "Call"
                ? Phone
                : item.type === "WhatsApp"
                  ? MessageCircle
                  : item.type === "Email"
                    ? Mail
                    : CalendarClock;
            const day = dueDay(item);
            const date = followupDate(item.due_date);
            const overdueDays = Math.round(
              (Date.parse(today) - Date.parse(day)) / 86_400_000,
            );
            const dueTime =
              item.due_time?.slice(0, 5) ||
              date.toLocaleTimeString("en-IN", {
                hour: "2-digit",
                minute: "2-digit",
              });
            const dueLabel = !day
              ? "Date unavailable"
              : day === today
                ? `Today · ${dueTime}`
                : `${date.toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year:
                      date.getFullYear() !== new Date().getFullYear()
                        ? "numeric"
                        : undefined,
                  })} · ${dueTime}`;
            return (
              <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={done}
                    aria-label={`${done ? "Reopen" : "Complete"} ${item.title}`}
                    disabled={busy || cancelled}
                    onClick={() => onToggle(item)}
                    className={cn(
                      "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2 disabled:opacity-50",
                      done
                        ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                        : overdue
                          ? "border-red-400 dark:border-red-400"
                          : "border-[var(--border-strong)] bg-[var(--bg-card)]",
                    )}
                  >
                    {done && (
                      <Check
                        size={13}
                        aria-hidden="true"
                        className="scale-in"
                      />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      <p
                        className={cn(
                          "min-w-0 break-words text-[13px] font-semibold",
                          done || cancelled
                            ? "text-[var(--text-subtle)]"
                            : "text-[var(--text-primary)]",
                          done && "line-through",
                        )}
                      >
                        {item.title}
                      </p>
                      <Tag
                        tone={
                          TONES[
                            done
                              ? "brand"
                              : cancelled
                                ? "slate"
                                : overdue
                                  ? "red"
                                  : "amber"
                          ]
                        }
                      >
                        {done
                          ? "Done"
                          : cancelled
                            ? "Cancelled"
                            : overdue
                              ? `${overdueDays}d overdue · ${dueLabel}`
                              : dueLabel}
                      </Tag>
                      {item.priority !== "medium" && (
                        <Tag
                          tone={
                            TONES[
                              item.priority === "urgent"
                                ? "red"
                                : item.priority === "high"
                                  ? "orange"
                                  : "slate"
                            ]
                          }
                        >
                          {item.priority}
                        </Tag>
                      )}
                      {item.status === "rescheduled" && (
                        <Tag tone={TONES.violet}>Rescheduled</Tag>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-subtle)]">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1",
                          TONES[tone].text,
                        )}
                      >
                        <TypeIcon size={12} aria-hidden="true" />
                        {item.type}
                      </span>
                      <span>
                        ·{" "}
                        {item.lead_name ||
                          (item.lead_id
                            ? `Lead #${item.lead_id}`
                            : "No linked lead")}
                      </span>
                      <span>· {item.assigned_user_name || "Unassigned"}</span>
                      {(done || cancelled) && <span>· {dueLabel}</span>}
                      {busy && <span role="status">Saving…</span>}
                    </div>
                    {item.notes && (
                      <p className="mt-1.5 break-words text-xs leading-relaxed text-[var(--text-subtle)]">
                        {item.notes}
                      </p>
                    )}
                    {errors[item.id] && (
                      <p
                        role="alert"
                        className="mt-2 text-xs text-red-700 dark:text-red-300"
                      >
                        {errors[item.id]}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {item.lead_phone && (
                        <>
                          <a
                            href={`tel:${item.lead_phone}`}
                            aria-label={`Call ${item.lead_name || item.title}`}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-sky-700! hover:bg-sky-50 dark:text-sky-300! dark:hover:bg-sky-500/10"
                          >
                            <Phone size={12} aria-hidden="true" />
                            Call
                          </a>
                          <a
                            href={`https://wa.me/${item.lead_phone.replace(/\D/g, "")}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`WhatsApp ${item.lead_name || item.title}`}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--brand-hover)]! hover:bg-[var(--bg-hover)] dark:text-emerald-300!"
                          >
                            <MessageCircle size={12} aria-hidden="true" />
                            WhatsApp
                          </a>
                        </>
                      )}
                      <button
                        type="button"
                        aria-label={`Edit ${item.title}`}
                        disabled={busy}
                        onClick={() => onEdit(item)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                      >
                        <Pencil size={12} aria-hidden="true" />
                        Edit
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${item.title}`}
                        disabled={busy}
                        onClick={() => onDelete(item)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-500/10"
                      >
                        <Trash2 size={12} aria-hidden="true" />
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
