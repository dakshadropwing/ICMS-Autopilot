"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, RefreshCw, X } from "lucide-react";
import { Button } from "@uniex/shared-ui";
import { crmApi, type CRMFollowUp, type CRMLead } from "@/lib/api";
import { PanelError } from "./CrmDashboardPanels";
import { FollowupDeleteDialog, FollowupFormDialog } from "./FollowupDialogs";
import {
  FollowupsSkeleton,
  FollowupsSummary,
  FollowupsWorkspace,
} from "./FollowupsWorkspace";
import {
  filterFollowups,
  followupCounts,
  followupPayload,
  localDay,
  type FollowupBucket,
  type FollowupFormValues,
} from "./followupModel";
import { leadErrorMessage } from "./leadModel";

export default function FollowupsSection() {
  const params = useSearchParams();
  const query = `${params?.get("action") ?? ""}:${params?.get("leadId") ?? ""}`;
  const parsedLeadId = Number(params?.get("leadId"));
  const leadId =
    Number.isSafeInteger(parsedLeadId) && parsedLeadId > 0
      ? parsedLeadId
      : undefined;
  const [syncedQuery, setSyncedQuery] = useState(query);
  const [creating, setCreating] = useState(params?.get("action") === "new");
  const [editing, setEditing] = useState<CRMFollowUp | null>(null);
  const [deleting, setDeleting] = useState<CRMFollowUp | null>(null);
  const [items, setItems] = useState<CRMFollowUp[]>([]);
  const [leads, setLeads] = useState<CRMLead[] | null>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [success, setSuccess] = useState("");
  const [bucket, setBucket] = useState<FollowupBucket>("all");
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [pinned, setPinned] = useState<number[]>([]);
  const [pending, setPending] = useState(new Set<number>());
  const pendingRef = useRef(new Set<number>());
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [today, setToday] = useState(localDay);

  if (syncedQuery !== query) {
    setSyncedQuery(query);
    setCreating(params?.get("action") === "new");
  }

  const load = useCallback(
    () =>
      Promise.allSettled([crmApi.listFollowups(), crmApi.listLeads()])
        .then(([followups, lookup]) => {
          if (followups.status === "fulfilled") {
            setItems(followups.value);
            setLoadError("");
          } else
            setLoadError(
              leadErrorMessage(
                followups.reason,
                "Could not load follow-ups. Try again.",
              ),
            );
          if (lookup.status === "fulfilled") {
            setLeads(lookup.value);
            setLookupError("");
          } else {
            setLeads(null);
            setLookupError(
              "Lead lookup is unavailable. Your follow-ups are still accessible.",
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
  const selectBucket = (next: FollowupBucket) => {
    setBucket(next);
    resetPins();
  };
  const clear = () => {
    setBucket("all");
    setSearch("");
    setType("");
    resetPins();
  };
  const counts = followupCounts(items, today);
  const visible = filterFollowups(items, bucket, search, type, pinned, today);

  const toggle = async (item: CRMFollowUp) => {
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
      const updated = await crmApi.updateFollowup(
        item.id,
        completing
          ? {
              status: "completed",
              outcome: "Follow-up completed successfully.",
            }
          : { status: "pending" },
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
          "Could not update this follow-up. Try again.",
        ),
      }));
    } finally {
      pendingRef.current.delete(item.id);
      setPending(new Set(pendingRef.current));
    }
  };

  const handleCancel = async (item: CRMFollowUp) => {
    if (pendingRef.current.has(item.id)) return;
    pendingRef.current.add(item.id);
    setPending(new Set(pendingRef.current));
    setItems((current) =>
      current.map((row) => row.id === item.id ? { ...row, status: 'cancelled' } : row)
    );
    try {
      const updated = await crmApi.updateFollowup(item.id, { status: 'cancelled' });
      setItems((current) =>
        current.map((row) => (row.id === item.id ? updated : row))
      );
      setSuccess('Follow-up cancelled.');
    } catch (failure) {
      setItems((current) =>
        current.map((row) => (row.id === item.id ? item : row))
      );
      setErrors((current) => ({ ...current, [item.id]: leadErrorMessage(failure, 'Could not cancel this follow-up. Try again.') }));
    } finally {
      pendingRef.current.delete(item.id);
      setPending(new Set(pendingRef.current));
    }
  };

  const save = async (values: FollowupFormValues) => {
    const payload = followupPayload(values);
    if (editing) {
      delete payload.lead_id;
      const updated = await crmApi.updateFollowup(editing.id, payload);
      setItems((current) =>
        current.map((item) => (item.id === editing.id ? updated : item)),
      );
      setErrors((current) => {
        const next = { ...current };
        delete next[editing.id];
        return next;
      });
      setSuccess("Follow-up updated.");
    } else {
      const created = await crmApi.createFollowup(payload);
      setItems((current) => [...current, created]);
      clear();
      setSuccess("Follow-up scheduled.");
    }
  };

  return (
    <div className="crm-smooth flex min-w-0 flex-col gap-6 sm:-m-4 lg:-m-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            Follow-ups
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Keep calls, meetings and next steps on schedule.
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
            Schedule follow-up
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
        <FollowupsSkeleton />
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
          <FollowupsSummary
            items={items}
            counts={counts}
            bucket={bucket}
            onBucket={selectBucket}
            today={today}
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
          <FollowupsWorkspace
            items={visible}
            allItems={items}
            counts={counts}
            bucket={bucket}
            search={search}
            type={type}
            pending={pending}
            errors={errors}
            today={today}
            onBucket={selectBucket}
            onSearch={(value) => {
              setSearch(value);
              resetPins();
            }}
            onType={(value) => {
              setType(value);
              resetPins();
            }}
            onClear={clear}
            onCreate={() => setCreating(true)}
            onToggle={(item) => void toggle(item)}
            onEdit={setEditing}
            onDelete={setDeleting}
            onCancel={(item) => void handleCancel(item)}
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
        <FollowupFormDialog
          key={editing?.id ?? `new-${leadId ?? ""}`}
          item={editing ?? undefined}
          leadId={leadId}
          leads={loading ? null : leads}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={save}
        />
      )}
      {deleting && (
        <FollowupDeleteDialog
          item={deleting}
          onClose={() => setDeleting(null)}
          onDelete={async () => {
            await crmApi.deleteFollowup(deleting.id);
            setItems((current) =>
              current.filter((item) => item.id !== deleting.id),
            );
            setSuccess("Follow-up deleted.");
          }}
        />
      )}
    </div>
  );
}
