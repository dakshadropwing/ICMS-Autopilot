import type { CRMFollowUp } from "@/lib/api";

export type FollowupBucket =
  "all" | "overdue" | "today" | "upcoming" | "completed" | "cancelled";
export const FOLLOWUP_TYPES = [
  "Call",
  "WhatsApp",
  "Email",
  "Meeting",
  "Quote Follow-up",
];
export const FOLLOWUP_STATUSES = [
  "pending",
  "completed",
  "rescheduled",
  "cancelled",
];
export const FOLLOWUP_PRIORITIES = ["low", "medium", "high", "urgent"];

export const localDay = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export function followupDate(raw: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [year, month, day] = raw.split("-").map(Number);
    return new Date(year, month - 1, day);
  }
  return new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(raw) ? raw : `${raw}Z`);
}

export function dueDay(item: CRMFollowUp): string {
  const date = followupDate(item.due_date);
  return Number.isNaN(date.getTime()) ? "" : localDay(date);
}

export const actionable = (item: CRMFollowUp) =>
  item.status !== "completed" && item.status !== "cancelled";
export const doneToday = (item: CRMFollowUp, today = localDay()) =>
  item.status === "completed" &&
  !!item.completed_at &&
  localDay(followupDate(item.completed_at)) === today;

export function inBucket(
  item: CRMFollowUp,
  bucket: FollowupBucket,
  today = localDay(),
): boolean {
  if (bucket === "all") return true;
  if (bucket === "completed" || bucket === "cancelled")
    return item.status === bucket;
  if (!actionable(item) || !dueDay(item)) return false;
  return bucket === "today"
    ? dueDay(item) === today
    : bucket === "overdue"
      ? dueDay(item) < today
      : dueDay(item) > today;
}

export function followupCounts(
  items: CRMFollowUp[],
  today = localDay(),
): Record<FollowupBucket, number> {
  return {
    all: items.length,
    overdue: items.filter((f) => inBucket(f, "overdue", today)).length,
    today: items.filter((f) => inBucket(f, "today", today)).length,
    upcoming: items.filter((f) => inBucket(f, "upcoming", today)).length,
    completed: items.filter((f) => f.status === "completed").length,
    cancelled: items.filter((f) => f.status === "cancelled").length,
  };
}

export function filterFollowups(
  items: CRMFollowUp[],
  bucket: FollowupBucket,
  search: string,
  type: string,
  pinned: number[],
  today = localDay(),
) {
  const query = search.trim().toLowerCase();
  return items
    .filter(
      (item) =>
        (inBucket(item, bucket, today) || pinned.includes(item.id)) &&
        (!type || item.type === type) &&
        (!query ||
          [
            item.title,
            item.lead_name,
            item.lead_phone,
            item.assigned_user_name,
            item.notes,
          ].some((value) => value?.toLowerCase().includes(query))),
    )
    .sort(
      (a, b) =>
        Number(!actionable(a) && !pinned.includes(a.id)) - Number(!actionable(b) && !pinned.includes(b.id)) || followupDate(a.due_date).getTime() - followupDate(b.due_date).getTime(),
    );
}

export interface FollowupFormValues {
  lead_id?: number;
  title: string;
  type: string;
  due_date: string;
  due_time: string;
  priority: string;
  status: string;
  notes: string;
}

export function followupForm(
  item?: CRMFollowUp,
  leadId?: number,
): FollowupFormValues {
  return {
    lead_id: item?.lead_id ?? leadId,
    title: item?.title ?? "",
    type: item?.type ?? "Call",
    due_date: item ? dueDay(item) : localDay(),
    due_time: item?.due_time?.slice(0, 5) || "11:00",
    priority: item?.priority ?? "medium",
    status: item?.status ?? "pending",
    notes: item?.notes ?? "",
  };
}

export function followupPayload(
  values: FollowupFormValues,
): Partial<CRMFollowUp> {
  if (!values.title.trim())
    throw new Error("Enter a purpose for this follow-up.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.due_date))
    throw new Error("Choose a valid due date.");
  const time = values.due_time || "10:00";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    throw new Error("Choose a valid time.");
  const date = new Date(`${values.due_date}T${time}:00`);
  if (
    Number.isNaN(date.getTime()) ||
    localDay(date) !== values.due_date ||
    date.getHours() !== Number(time.slice(0, 2)) ||
    date.getMinutes() !== Number(time.slice(3))
  )
    throw new Error(
      "This date or time is invalid in your time zone. Choose another.",
    );
  return {
    ...values,
    title: values.title.trim(),
    due_date: date.toISOString(),
    due_time: time,
  };
}
