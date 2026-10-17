"use client";
import React, { useState, useEffect } from "react";
import { Button } from "@uniex/shared-ui";
import type { CRMTask, CRMLead } from "@/lib/api";
import CrmDialogFrame, { crmFormControlClass } from "./CrmDialogFrame";
import { taskForm, TASK_PRIORITIES, type TaskFormValues } from "./taskModel";
import { leadErrorMessage } from "./leadModel";
export function TaskDeleteDialog({
  item,
  onClose,
  onDelete,
}: {
  item: CRMTask;
  onClose: () => void;
  onDelete: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <CrmDialogFrame
      title="Delete task"
      subtitle="Remove this sales task."
      tone="red"
      busy={busy}
      onClose={onClose}
    >
      <p className="break-words text-sm text-[var(--text-secondary)]">
        Delete “{item.title}”? This cannot be undone.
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
          disabled={busy}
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
                  "Could not delete the task. Try again.",
                ),
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Deleting…" : "Delete task"}
        </Button>
      </div>
    </CrmDialogFrame>
  );
}

export function TaskFormDialog({
  item,
  leads,
  onClose,
  onSave,
}: {
  item?: CRMTask;
  leads: CRMLead[] | null;
  onClose: () => void;
  onSave: (values: TaskFormValues) => Promise<void>;
}) {
  const [values, setValues] = useState(() => taskForm(item));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  
  const [executives, setExecutives] = useState<{id: number, first_name: string, last_name: string}[]>([]);
  
  useEffect(() => {
    import('@/lib/api').then(({ adminApi }) => {
      adminApi.getUsers(0, 100)
        .then((users: any[]) => {
          const salesUsers = (users || []).filter((u: any) => 
            u.role === 'sales_executive' || u.role === 'admin' || u.role === 'superadmin'
          );
          setExecutives(salesUsers.map((u: any) => ({
            id: u.id,
            first_name: u.first_name || '',
            last_name: u.last_name || '',
          })));
        })
        .catch(console.error);
    });
  }, []);

  const set = <K extends keyof TaskFormValues>(
    key: K,
    value: TaskFormValues[K],
  ) => setValues((current) => ({ ...current, [key]: value }));
  return (
    <CrmDialogFrame
      title={item ? "Edit sales task" : "Create sales task"}
      subtitle="Set the next deliverable, priority and optional due date."
      tone="teal"
      busy={busy}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onSave(values);
            onClose();
          } catch (failure) {
            setError(
              leadErrorMessage(failure, "Could not save the task. Try again."),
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
          <label className="col-span-full flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            Task title
            <input
              required
              value={values.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="Prepare a customized rate card"
              className={crmFormControlClass}
            />
          </label>
          <label className="col-span-full flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            Assigned to (Sales Executive)
            <select
              aria-label="Assigned Sales Executive"
              value={values.assigned_user_id ?? ""}
              onChange={(e) =>
                set(
                  "assigned_user_id",
                  e.target.value ? Number(e.target.value) : undefined,
                )
              }
              className={crmFormControlClass}
            >
              <option value="">Unassigned</option>
              {executives.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.first_name} {user.last_name}
                </option>
              ))}
            </select>
          </label>
          {item ? (
            <p className="col-span-full text-[13px] text-[var(--text-subtle)]">
              Linked lead:{" "}
              {item.lead_name ||
                (item.lead_id ? `Lead #${item.lead_id}` : "None")}
              . The lead link is set when the task is created.
            </p>
          ) : (
            <label className="col-span-full flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              Related lead (optional)
              <select
                aria-label="Related lead (optional)"
                disabled={leads === null}
                value={values.lead_id ?? ""}
                onChange={(e) =>
                  set(
                    "lead_id",
                    e.target.value ? Number(e.target.value) : undefined,
                  )
                }
                className={crmFormControlClass}
              >
                <option value="">None / General task</option>
                {leads?.map((lead) => (
                  <option key={lead.id} value={lead.id}>
                    {lead.full_name}
                  </option>
                ))}
              </select>
              {leads === null && (
                <span className="text-[var(--text-subtle)]">
                  Lead lookup is unavailable. You can still create a general
                  task.
                </span>
              )}
            </label>
          )}
          <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            Priority
            <select
              aria-label="Priority"
              value={values.priority}
              onChange={(e) => set("priority", e.target.value)}
              className={crmFormControlClass}
            >
              {Array.from(new Set([...TASK_PRIORITIES, values.priority])).map(
                (priority) => (
                  <option key={priority} value={priority}>
                    {priority.charAt(0).toUpperCase() + priority.slice(1)}
                  </option>
                ),
              )}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            Due date (optional)
            <input
              type="date"
              value={values.due_date}
              onInput={(e) => set("due_date", e.currentTarget.value)}
              className={crmFormControlClass}
            />
          </label>
          {item && (
            <label className="col-span-full flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              Status
              <select
                aria-label="Status"
                value={values.status}
                onChange={(e) => set("status", e.target.value)}
                className={crmFormControlClass}
              >
                {Array.from(
                  new Set(["pending", "completed", values.status]),
                ).map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </label>
          )}
          <label className="col-span-full flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            Description
            <textarea
              rows={3}
              value={values.description}
              onChange={(e) => set("description", e.target.value)}
              className={crmFormControlClass}
            />
          </label>
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-soft)] pt-3">
          <Button
            type="button"
            variant="outline"
            className="btn-compact"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            className="btn-compact"
            disabled={busy}
          >
            {busy ? "Saving…" : item ? "Save changes" : "Add task"}
          </Button>
        </div>
      </form>
    </CrmDialogFrame>
  );
}
