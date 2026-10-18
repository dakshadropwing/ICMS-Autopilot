"use client";

import { useState } from "react";
import { Button } from "@uniex/shared-ui";
import type { CRMFollowUp, CRMLead } from "@/lib/api";
import CrmDialogFrame, { crmFormControlClass } from "./CrmDialogFrame";
import {
  followupForm,
  FOLLOWUP_PRIORITIES,
  FOLLOWUP_STATUSES,
  FOLLOWUP_TYPES,
  type FollowupFormValues,
} from "./followupModel";
import { leadErrorMessage } from "./leadModel";

export function FollowupFormDialog({
  item,
  leadId,
  leads,
  onClose,
  onSave,
}: {
  item?: CRMFollowUp;
  leadId?: number;
  leads: CRMLead[] | null;
  onClose: () => void;
  onSave: (values: FollowupFormValues) => Promise<void>;
}) {
  const [values, setValues] = useState(() => followupForm(item, leadId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof FollowupFormValues>(
    key: K,
    value: FollowupFormValues[K],
  ) => setValues((current) => ({ ...current, [key]: value }));
  const types = Array.from(
    new Set([...(item ? ["General"] : []), ...FOLLOWUP_TYPES, values.type]),
  );
  return (
    <CrmDialogFrame
      title={item ? "Edit follow-up" : "Schedule follow-up"}
      subtitle="Set a clear purpose and a local date and time."
      tone="amber"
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
              leadErrorMessage(
                failure,
                "Could not save the follow-up. Try again.",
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
          <label className="col-span-full flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            Purpose
            <input
              required
              value={values.title}
              onChange={(e) => set("title", e.target.value)}
              className={crmFormControlClass}
              placeholder="Discuss the shipping proposal"
            />
          </label>
          {!item && (
            <label className="col-span-full flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              Lead (optional)
              <select
                aria-label="Lead (optional)"
                value={values.lead_id ?? ""}
                disabled={leads === null}
                onChange={(e) =>
                  set(
                    "lead_id",
                    e.target.value ? Number(e.target.value) : undefined,
                  )
                }
                className={crmFormControlClass}
              >
                <option value="">No linked lead</option>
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
                  Lead lookup is unavailable. You can still schedule this
                  reminder.
                </span>
              )}
            </label>
          )}
          {item && (
            <p className="col-span-full text-[13px] text-[var(--text-subtle)]">
              Linked lead:{" "}
              {item.lead_name ||
                (item.lead_id ? `Lead #${item.lead_id}` : "None")}
            </p>
          )}
          <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            Type
            <select
              aria-label="Type"
              value={values.type}
              onChange={(e) => set("type", e.target.value)}
              className={crmFormControlClass}
            >
              {types.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            Priority
            <select
              aria-label="Priority"
              value={values.priority}
              onChange={(e) => set("priority", e.target.value)}
              className={crmFormControlClass}
            >
              {Array.from(
                new Set([...FOLLOWUP_PRIORITIES, values.priority]),
              ).map((priority) => (
                <option key={priority} value={priority}>
                  {priority.charAt(0).toUpperCase() + priority.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            Due date
            <input
              type="date"
              required
              value={values.due_date}
              onInput={(e) => set("due_date", e.currentTarget.value)}
              className={crmFormControlClass}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            Time
            <input
              type="time"
              required
              value={values.due_time}
              onInput={(e) => set("due_time", e.currentTarget.value)}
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
                {Array.from(new Set([...FOLLOWUP_STATUSES, values.status])).map(
                  (status) => (
                    <option key={status}>{status}</option>
                  ),
                )}
              </select>
            </label>
          )}
          <label className="col-span-full flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            Notes
            <textarea
              rows={3}
              value={values.notes}
              onChange={(e) => set("notes", e.target.value)}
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
            {busy ? "Saving…" : item ? "Save changes" : "Schedule follow-up"}
          </Button>
        </div>
      </form>
    </CrmDialogFrame>
  );
}

export function FollowupDeleteDialog({
  item,
  onClose,
  onDelete,
}: {
  item: CRMFollowUp;
  onClose: () => void;
  onDelete: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <CrmDialogFrame
      title="Delete follow-up"
      subtitle="Remove this scheduled reminder."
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
                  "Could not delete the follow-up. Try again.",
                ),
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Deleting…" : "Delete follow-up"}
        </Button>
      </div>
    </CrmDialogFrame>
  );
}
