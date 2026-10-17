"use client";
import {
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Pencil,
  Search,
  Trash2,
} from "lucide-react";
import { cn } from "@uniex/shared-ui";
import type { CRMTask } from "@/lib/api";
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
  taskDay,
  taskInBucket,
  TASK_PRIORITIES,
  type TaskBucket,
} from "./taskModel";
import { parseCrmDate } from "./crmDates";
const queues: { key: TaskBucket; label: string; tone: Tone }[] = [
  { key: "all", label: "All", tone: "sky" },
  { key: "pending", label: "Pending", tone: "teal" },
  { key: "overdue", label: "Overdue", tone: "red" },
  { key: "today", label: "Today", tone: "amber" },
  { key: "upcoming", label: "Upcoming", tone: "violet" },
  { key: "undated", label: "No due date", tone: "slate" },
  { key: "completed", label: "Completed", tone: "brand" },
];
export function TasksSummary({
  counts,
  bucket,
  onBucket,
}: {
  counts: Record<TaskBucket, number>;
  bucket: TaskBucket;
  onBucket: (bucket: TaskBucket) => void;
}) {
  const entries = [queues[0], queues[1], queues[2], queues[3], queues[6]];
  const icons = [CheckSquare, Clock, Bell, Calendar, CheckCircle2];
  return (
    <div className="crm-smooth @container">
      <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] @5xl:grid-cols-5">
        {entries.map((entry, index) => {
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
                    {entry.key === "all" ? "Sales tasks" : entry.label}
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
                  {entry.key === "all"
                    ? "Across all statuses"
                    : entry.key === "pending"
                      ? "Open deliverables"
                      : entry.key === "overdue"
                        ? "Needs attention"
                        : entry.key === "today"
                          ? "Due today"
                          : "Finished deliverables"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
export function TasksSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <span role="status" className="sr-only">
        Loading sales tasks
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
      <Panel title="Task queue" style="tasks">
        <div className="skeleton mb-4 h-10 rounded-lg" />
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton mb-3 h-24 rounded-lg" />
        ))}
      </Panel>
    </div>
  );
}
function TaskRow({
  task,
  today,
  busy,
  error,
  onToggle,
  onEdit,
  onDelete,
}: {
  task: CRMTask;
  today: string;
  busy: boolean;
  error?: string;
  onToggle: (task: CRMTask) => void;
  onEdit: (task: CRMTask) => void;
  onDelete: (task: CRMTask) => void;
}) {
  const done = task.status === "completed";
  const overdue = taskInBucket(task, "overdue", today);
  const day = taskDay(task);
  const due =
    day === today
      ? "Today"
      : day
        ? parseCrmDate(task.due_date ?? "").toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: day.slice(0, 4) !== today.slice(0, 4) ? "numeric" : undefined,
          })
        : "No due date";
  const overdueDays = Math.round(
    (Date.parse(today) - Date.parse(day)) / 86_400_000,
  );
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-start gap-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={`${done ? "Reopen" : "Complete"} ${task.title}`}
          disabled={busy}
          onClick={() => onToggle(task)}
          className={cn(
            "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2 disabled:opacity-50",
            done
              ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
              : overdue
                ? "border-red-400"
                : "border-[var(--border-strong)] bg-[var(--bg-card)]",
          )}
        >
          {done && <Check size={13} aria-hidden="true" className="scale-in" />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <p
              className={cn(
                "min-w-0 break-words text-[13px] font-semibold",
                done
                  ? "text-[var(--text-subtle)] line-through"
                  : "text-[var(--text-primary)]",
              )}
            >
              {task.title}
            </p>
            <Tag
              tone={
                TONES[
                  done
                    ? "brand"
                    : overdue
                      ? "red"
                      : day === today
                        ? "amber"
                        : "slate"
                ]
              }
            >
              {done
                ? "Done"
                : overdue
                  ? `${overdueDays}d overdue · ${due}`
                  : due}
            </Tag>
            <Tag
              tone={
                TONES[
                  task.priority === "urgent"
                    ? "red"
                    : task.priority === "high"
                      ? "orange"
                      : "slate"
                ]
              }
            >
              {task.priority}
            </Tag>
          </div>
          {task.description && (
            <p className="mt-1.5 break-words text-xs leading-relaxed text-[var(--text-subtle)]">
              {task.description}
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-1 text-xs text-[var(--text-subtle)]">
            <span>
              {task.lead_name ||
                (task.lead_id ? `Lead #${task.lead_id}` : "General task")}
            </span>
            <span>· {task.assigned_user_name || "Unassigned"}</span>
            {done && <span>· {due}</span>}
            {busy && <span role="status">Saving…</span>}
          </div>
          {error && (
            <p
              role="alert"
              className="mt-2 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-1">
            <button
              type="button"
              aria-label={`Edit ${task.title}`}
              disabled={busy}
              onClick={() => onEdit(task)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
            >
              <Pencil size={12} aria-hidden="true" />
              Edit
            </button>
            <button
              type="button"
              aria-label={`Delete ${task.title}`}
              disabled={busy}
              onClick={() => onDelete(task)}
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
}
export function TasksWorkspace({
  tasks,
  total,
  counts,
  bucket,
  search,
  priority,
  pending,
  errors,
  today,
  onBucket,
  onSearch,
  onPriority,
  onClear,
  onCreate,
  onToggle,
  onEdit,
  onDelete,
}: {
  tasks: CRMTask[];
  total: number;
  counts: Record<TaskBucket, number>;
  bucket: TaskBucket;
  search: string;
  priority: string;
  pending: Set<number>;
  errors: Record<number, string>;
  today: string;
  onBucket: (bucket: TaskBucket) => void;
  onSearch: (value: string) => void;
  onPriority: (value: string) => void;
  onClear: () => void;
  onCreate: () => void;
  onToggle: (task: CRMTask) => void;
  onEdit: (task: CRMTask) => void;
  onDelete: (task: CRMTask) => void;
}) {
  const filtered = bucket !== "all" || !!search || !!priority;
  return (
    <Panel
      title="Task queue"
      style="tasks"
      action={
        <span className="text-xs tabular-nums text-[var(--text-subtle)]">
          {num.format(tasks.length)} shown
        </span>
      }
    >
      <div className="mb-4 flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          {queues.map((queue) => (
            <FilterChip
              key={queue.key}
              active={bucket === queue.key}
              tone={queue.tone}
              onClick={() => onBucket(queue.key)}
            >
              {queue.label}
              <span className="tabular-nums">
                {num.format(counts[queue.key])}
              </span>
            </FilterChip>
          ))}
        </div>
        <div className="flex flex-col gap-2 @lg:flex-row">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search tasks</span>
            <Search
              size={15}
              aria-hidden="true"
              className="absolute left-3 top-2.5 text-[var(--text-subtle)]"
            />
            <input
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              placeholder="Search title, description, lead or owner…"
              className={cn(crmFormControlClass, "w-full pl-9")}
            />
          </label>
          <label>
            <span className="sr-only">Filter by priority</span>
            <select
              aria-label="Filter by priority"
              value={priority}
              onChange={(e) => onPriority(e.target.value)}
              className={cn(crmFormControlClass, "w-full @lg:w-44")}
            >
              <option value="">All priorities</option>
              {TASK_PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {value.charAt(0).toUpperCase() + value.slice(1)}
                </option>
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
            aria-label="Task completion progress"
            aria-valuemin={0}
            aria-valuemax={Math.max(total, 1)}
            aria-valuenow={counts.completed}
            aria-valuetext={`${counts.completed} of ${total} tasks complete`}
            className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-[var(--border-soft)]"
          >
            <div
              className="h-full rounded-full bg-[var(--brand-primary)] transition-[width] motion-reduce:transition-none"
              style={{
                width: `${total ? (counts.completed / total) * 100 : 0}%`,
              }}
            />
          </div>
          <span className="text-xs tabular-nums text-[var(--text-subtle)]">
            {counts.completed} of {total} complete
          </span>
        </div>
      </div>
      {tasks.length ? (
        <ul className="divide-y divide-[var(--border-soft)]">
          {tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              today={today}
              busy={pending.has(task.id)}
              error={errors[task.id]}
              onToggle={onToggle}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </ul>
      ) : (
        <PanelEmpty
          icon={CheckSquare}
          tone="teal"
          title={total ? "No matching tasks" : "No sales tasks yet"}
          description={
            total
              ? "Change the queue or filters to find another task."
              : "Create a deliverable and link it to a lead when useful."
          }
          actionLabel={total ? "Reset view" : "Add task"}
          onAction={total ? onClear : onCreate}
        />
      )}
    </Panel>
  );
}
