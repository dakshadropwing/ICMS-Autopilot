"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, RefreshCw, X } from "lucide-react";
import { Button } from "@uniex/shared-ui";
import { crmApi, type CRMTask, type CRMLead } from "@/lib/api";
import { PanelError } from "./CrmDashboardPanels";
import { TaskDeleteDialog, TaskFormDialog } from "./TaskDialogs";
import { TasksSkeleton, TasksSummary, TasksWorkspace } from "./TasksWorkspace";
import {
  filterTasks,
  taskCounts,
  taskPayload,
  type TaskBucket,
  type TaskFormValues,
} from "./taskModel";
import { localDay } from "./crmDates";
import { leadErrorMessage } from "./leadModel";

export default function TasksSection() {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CRMTask | null>(null);
  const [deleting, setDeleting] = useState<CRMTask | null>(null);
  const [items, setItems] = useState<CRMTask[]>([]);
  const [leads, setLeads] = useState<CRMLead[] | null>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [success, setSuccess] = useState("");
  const [bucket, setBucket] = useState<TaskBucket>("all");
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("");
  const [pinned, setPinned] = useState<number[]>([]);
  const [pending, setPending] = useState(new Set<number>());
  const pendingRef = useRef(new Set<number>());
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [today, setToday] = useState(localDay);

  const load = useCallback(
    () =>
      Promise.allSettled([crmApi.listTasks(), crmApi.listLeads()])
        .then(([tasks, lookup]) => {
          if (tasks.status === "fulfilled") {
            setItems(tasks.value);
            setLoadError("");
          } else
            setLoadError(
              leadErrorMessage(
                tasks.reason,
                "Could not load tasks. Try again.",
              ),
            );
          if (lookup.status === "fulfilled") {
            setLeads(lookup.value);
            setLookupError("");
          } else {
            setLeads(null);
            setLookupError(
              "Lead lookup is unavailable. Your tasks are still accessible.",
            );
          }
        })
        .finally(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const update = () => setToday(localDay());
    const timer = window.setInterval(update, 60_000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);

  const resetPins = () => setPinned([]);
  const selectBucket = (next: TaskBucket) => {
    setBucket(next);
    resetPins();
  };
  const clear = () => {
    setBucket("all");
    setSearch("");
    setPriority("");
    resetPins();
  };
  const counts = taskCounts(items, today);
  const visible = filterTasks(items, bucket, search, priority, pinned, today);

  const toggle = async (item: CRMTask) => {
    if (pendingRef.current.has(item.id)) return;
    pendingRef.current.add(item.id);
    setPending(new Set(pendingRef.current));
    setErrors((current) => {
      const next = { ...current };
      delete next[item.id];
      return next;
    });
    setPinned((current) =>
      current.includes(item.id) ? current : [...current, item.id],
    );
    const completing = item.status !== "completed";
    setItems((current) =>
      current.map((row) =>
        row.id === item.id
          ? {
              ...row,
              status: completing ? "completed" : "pending",
              completed_at: completing
                ? new Date().toISOString()
                : row.completed_at,
            }
          : row,
      ),
    );
    try {
      const updated = await crmApi.updateTask(
        item.id,
        completing ? { status: "completed" } : { status: "pending" },
      );
      setItems((current) =>
        current.map((row) => (row.id === item.id ? updated : row)),
      );
    } catch (failure) {
      setItems((current) =>
        current.map((row) => (row.id === item.id ? item : row)),
      );
      setErrors((current) => ({
        ...current,
        [item.id]: leadErrorMessage(
          failure,
          "Could not update this task. Try again.",
        ),
      }));
    } finally {
      pendingRef.current.delete(item.id);
      setPending(new Set(pendingRef.current));
    }
  };

  const save = async (values: TaskFormValues) => {
    const payload = taskPayload(values);
    if (editing) {
      delete payload.lead_id;
      const updated = await crmApi.updateTask(editing.id, payload);
      setItems((current) =>
        current.map((item) => (item.id === editing.id ? updated : item)),
      );
      setErrors((current) => {
        const next = { ...current };
        delete next[editing.id];
        return next;
      });
      setSuccess("Task updated.");
    } else {
      const created = await crmApi.createTask(payload);
      setItems((current) => [...current, created]);
      clear();
      setSuccess("Task created.");
    }
  };

  return (
    <div className="crm-smooth flex min-w-0 flex-col gap-6 sm:-m-4 lg:-m-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            Sales Tasks
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Prioritize deliverables and keep the next steps moving.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="btn-compact"
            disabled={loading || pending.size > 0}
            onClick={() => {
              setLoading(true);
              setLoadError("");
              setErrors({});
              resetPins();
              void load();
            }}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Refresh
          </Button>
          <Button
            variant="primary"
            className="btn-compact order-first sm:order-last"
            disabled={loading}
            onClick={() => setCreating(true)}
          >
            <Plus size={14} aria-hidden="true" />
            Add task
          </Button>
        </div>
      </header>
      {success && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg bg-emerald-50 p-3 text-[13px] text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300"
        >
          {success}
          <button
            type="button"
            aria-label="Dismiss success message"
            onClick={() => setSuccess("")}
            className="rounded-md p-1"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}
      {loading ? (
        <TasksSkeleton />
      ) : loadError ? (
        <PanelError
          message={loadError}
          onRetry={() => {
            setLoading(true);
            void load();
          }}
        />
      ) : (
        <>
          <TasksSummary
            counts={counts}
            bucket={bucket}
            onBucket={selectBucket}
          />
          {lookupError && (
            <PanelError
              message={lookupError}
              onRetry={() => {
                void crmApi
                  .listLeads()
                  .then((result) => {
                    setLeads(result);
                    setLookupError("");
                  })
                  .catch((failure) =>
                    setLookupError(
                      leadErrorMessage(
                        failure,
                        "Lead lookup is unavailable. Try again.",
                      ),
                    ),
                  );
              }}
            />
          )}
          <TasksWorkspace
            tasks={visible}
            total={items.length}
            counts={counts}
            bucket={bucket}
            search={search}
            priority={priority}
            pending={pending}
            errors={errors}
            today={today}
            onBucket={selectBucket}
            onSearch={(value) => {
              setSearch(value);
              resetPins();
            }}
            onPriority={(value) => {
              setPriority(value);
              resetPins();
            }}
            onClear={clear}
            onCreate={() => setCreating(true)}
            onToggle={(item) => void toggle(item)}
            onEdit={setEditing}
            onDelete={setDeleting}
          />
          {pinned.length > 0 && bucket !== "all" && (
            <p className="-mt-3 text-xs text-[var(--text-subtle)]">
              Updated reminders stay visible here so you can undo completion.
              Changing the view resets the queue.
            </p>
          )}
        </>
      )}
      {(creating || editing) && (
        <TaskFormDialog
          key={editing?.id ?? "new"}
          item={editing ?? undefined}
          leads={loading ? null : leads}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={save}
        />
      )}
      {deleting && (
        <TaskDeleteDialog
          item={deleting}
          onClose={() => setDeleting(null)}
          onDelete={async () => {
            await crmApi.deleteTask(deleting.id);
            setItems((current) =>
              current.filter((item) => item.id !== deleting.id),
            );
            setSuccess("Task deleted.");
          }}
        />
      )}
    </div>
  );
}
