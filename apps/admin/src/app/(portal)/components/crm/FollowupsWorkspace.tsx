"use client";

import {
  Ban,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { cn } from "@uniex/shared-ui";
import type { CRMFollowUp } from "@/lib/api";
import {
  FilterChip,
  IconChip,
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
  const icons = [Users, Bell, CalendarClock, Clock, CheckCircle2];
  const completedToday = items.filter((item) => doneToday(item, today)).length;
  return (
    <div className="crm-smooth @container">
      <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] @5xl:grid-cols-5">
        {buckets.slice(0, 5).map((entry, index) => {
          const featured = entry.key === "completed";
          const Icon = icons[index];
          return (
            <li
              key={entry.key}
              className={featured ? "col-span-2 @5xl:col-span-1" : ""}
            >
              <button
                type="button"
                aria-pressed={bucket === entry.key}
                onClick={() => onBucket(entry.key)}
                className={cn(
                  "flex h-full w-full flex-col px-4 py-4 text-left transition-colors focus-visible:relative focus-visible:z-10",
                  featured
                    ? "bg-gradient-to-br from-[#1d5a28] to-[#2a7c39] text-white hover:brightness-110"
                    : cn(
                        TONES[entry.tone].tint,
                        "hover:brightness-95 dark:hover:brightness-125",
                      ),
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "text-[11px] font-semibold uppercase tracking-wide",
                      featured ? "text-white/80" : "text-[var(--text-subtle)]",
                    )}
                  >
                    {entry.key === "all" ? "Scheduled" : entry.label}
                  </span>
                  {featured ? (
                    <span className="flex size-8 items-center justify-center rounded-lg bg-white/20">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                  ) : (
                    <IconChip icon={Icon} tone={entry.tone} />
                  )}
                </span>
                <span
                  className={cn(
                    "mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums",
                    !featured && "text-[var(--text-primary)]",
                  )}
                >
                  {num.format(counts[entry.key])}
                </span>
                <span
                  className={cn(
                    "mt-2 text-xs font-medium",
                    featured ? "text-white/80" : TONES[entry.tone].text,
                  )}
                >
                  {featured
                    ? `${num.format(completedToday)} done today`
                    : entry.key === "all"
                      ? "Across all statuses"
                      : entry.key === "overdue"
                        ? "Needs attention"
                        : entry.key === "today"
                          ? "Due today"
                          : "Plan ahead"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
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
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] @5xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <div
              key={i}
              className={cn(
                "skeleton h-32",
                i === 4 && "col-span-2 @5xl:col-span-1",
              )}
            />
          ))}
        </div>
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
  onCancel,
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
  onCancel?: (item: CRMFollowUp) => void;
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
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-sky-700! hover:bg-sky-50 dark:bg-sky-500/15 dark:text-sky-300! dark:hover:bg-sky-500/10"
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
                      {onCancel && item.status !== 'cancelled' && item.status !== 'completed' && (
                        <button
                          type="button"
                          aria-label={`Cancel ${item.title}`}
                          disabled={busy}
                          onClick={() => onCancel(item)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50 dark:bg-amber-500/15 disabled:opacity-50 dark:text-amber-300 dark:hover:bg-amber-500/10"
                        >
                          <Ban size={12} aria-hidden="true" />
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Delete ${item.title}`}
                        disabled={busy}
                        onClick={() => onDelete(item)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:bg-red-500/15 disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-500/10"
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
