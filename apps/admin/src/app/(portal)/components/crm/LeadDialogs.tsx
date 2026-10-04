"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Mail,
  Phone,
  MessageSquare,
  Package,
  Pencil,
  Trash2,
  UserCheck,
  Send,
  X,
} from "lucide-react";
import { Button, cn } from "@uniex/shared-ui";
import { crmApi, type CRMActivity, type CRMLead } from "@/lib/api";
import PortalModal from "../PortalModal";
import {
  Avatar,
  IconChip,
  PanelEmpty,
  PanelError,
  Tag,
  TONES,
  formatInr,
  num,
  stageTone,
} from "./CrmDashboardPanels";
import {
  LEAD_SOURCES,
  LEAD_STAGES,
  leadFormValues,
  validateLeadForm,
  leadErrorMessage,
  formatLeadTimestamp,
  type LeadFormValues,
} from "./leadModel";
import { leadControlClass } from "./LeadsWorkspace";

function DialogFrame({
  title,
  subtitle,
  onClose,
  children,
  wide = false,
  busy = false,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  busy?: boolean;
}) {
  return (
    <PortalModal
      variant="compact"
      ariaLabel={title}
      onClose={busy ? undefined : onClose}
    >
      <section
        className={cn(
          "@container flex max-h-[90vh] w-full min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-sm",
          wide ? "max-w-3xl" : "max-w-xl",
        )}
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-default)] bg-sky-50 px-4 py-3 dark:bg-sky-500/10">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              {title}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-subtle)]">{subtitle}</p>
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            disabled={busy}
            className="shrink-0 rounded-md p-1.5 text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto p-4">{children}</div>
      </section>
    </PortalModal>
  );
}

export function LeadFormDialog({
  lead,
  onClose,
  onSave,
}: {
  lead?: CRMLead;
  onClose: () => void;
  onSave: (values: LeadFormValues) => Promise<void>;
}) {
  const [values, setValues] = useState(() => leadFormValues(lead));
  const [errors, setErrors] = useState<
    Partial<Record<keyof LeadFormValues, string>>
  >({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const prefix = lead ? `edit-lead-${lead.id}` : "new-lead";
  const change = <K extends keyof LeadFormValues>(
    key: K,
    value: LeadFormValues[K],
  ) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  };
  const field = (
    key: keyof LeadFormValues,
    label: string,
    control: ReactNode,
  ) => (
    <div className="min-w-0">
      <label
        htmlFor={`${prefix}-${key}`}
        className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
      >
        {label}
      </label>
      {control}
      {errors[key] && (
        <p
          id={`${prefix}-${key}-error`}
          className="mt-1 text-xs text-red-600 dark:text-red-400"
        >
          {errors[key]}
        </p>
      )}
    </div>
  );
  const input = (
    key: keyof LeadFormValues,
    type = "text",
    placeholder?: string,
  ) => (
    <input
      id={`${prefix}-${key}`}
      type={type}
      value={values[key]}
      required={key === "full_name" || key === "phone"}
      min={type === "number" ? 0 : undefined}
      step={
        key === "expected_monthly_shipments"
          ? 1
          : type === "number"
            ? "any"
            : undefined
      }
      placeholder={placeholder}
      aria-invalid={!!errors[key]}
      aria-describedby={errors[key] ? `${prefix}-${key}-error` : undefined}
      onChange={(e) =>
        change(key, type === "number" ? Number(e.target.value) : e.target.value)
      }
      className={cn(
        leadControlClass,
        "w-full",
        errors[key] && "border-red-400 dark:border-red-400",
      )}
    />
  );
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const invalid = validateLeadForm(values);
    setErrors(invalid);
    if (Object.keys(invalid).length > 0) {
      setError("Please resolve the highlighted fields.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(values);
    } catch (reason) {
      setError(
        leadErrorMessage(
          reason,
          `Couldn't ${lead ? "update" : "create"} this lead. Please try again.`,
        ),
      );
    } finally {
      setSaving(false);
    }
  };
  return (
    <DialogFrame
      title={lead ? "Edit lead" : "Add new sales lead"}
      subtitle={
        lead
          ? `Update ${lead.full_name}'s contact and opportunity details.`
          : "Capture a contact and their expected shipping needs."
      }
      onClose={onClose}
      busy={saving}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-[13px] text-red-800 dark:bg-red-500/10 dark:text-red-300"
          >
            {error}
          </p>
        )}
        <fieldset
          disabled={saving}
          className="grid grid-cols-1 gap-3 @lg:grid-cols-2"
        >
          {field(
            "full_name",
            "Full name *",
            input("full_name", "text", "e.g. Ramesh Patel"),
          )}
          {field(
            "phone",
            "Phone number *",
            input("phone", "tel", "+91 98765 43210"),
          )}
          {field(
            "email",
            "Email address",
            input("email", "email", "client@company.com"),
          )}
          {field(
            "company_name",
            "Company name",
            input("company_name", "text", "Company or organisation"),
          )}
          {field(
            "source",
            "Lead source",
            <select
              id={`${prefix}-source`}
              value={values.source}
              onChange={(e) => change("source", e.target.value)}
              className={cn(leadControlClass, "w-full")}
            >
              {[...new Set([...LEAD_SOURCES, values.source])].map((source) => (
                <option key={source} value={source}>
                  {source}
                </option>
              ))}
            </select>,
          )}
          {lead &&
            field(
              "customer_type",
              "Customer type",
              <select
                id={`${prefix}-customer_type`}
                value={values.customer_type}
                onChange={(e) => change("customer_type", e.target.value)}
                className={cn(leadControlClass, "w-full")}
              >
                {[
                  ...new Set(["individual", "business", values.customer_type]),
                ].map((type) => (
                  <option key={type} value={type}>
                    {type === "individual"
                      ? "Individual"
                      : type === "business"
                        ? "Business"
                        : type}
                  </option>
                ))}
              </select>,
            )}
          {lead &&
            field(
              "pipeline_stage",
              "Pipeline stage",
              <select
                id={`${prefix}-pipeline_stage`}
                value={values.pipeline_stage}
                onChange={(e) => change("pipeline_stage", e.target.value)}
                className={cn(leadControlClass, "w-full")}
              >
                {LEAD_STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage}
                  </option>
                ))}
              </select>,
            )}
          {lead &&
            field(
              "priority",
              "Priority",
              <select
                id={`${prefix}-priority`}
                value={values.priority}
                onChange={(e) => change("priority", e.target.value)}
                className={cn(leadControlClass, "w-full")}
              >
                {["low", "medium", "high", "urgent"].map((priority) => (
                  <option key={priority} value={priority}>
                    {priority[0].toUpperCase() + priority.slice(1)}
                  </option>
                ))}
              </select>,
            )}
          {field(
            "expected_monthly_shipments",
            "Est. monthly shipments",
            input("expected_monthly_shipments", "number"),
          )}
          {field(
            "estimated_monthly_value",
            "Est. monthly value (₹)",
            input("estimated_monthly_value", "number"),
          )}
          {lead && (
            <div className="@lg:col-span-2">
              {field(
                "preferred_destination_countries",
                "Preferred destination countries",
                input(
                  "preferred_destination_countries",
                  "text",
                  "e.g. USA, UK, UAE",
                ),
              )}
            </div>
          )}
          {lead && (
            <div className="@lg:col-span-2">
              {field(
                "notes",
                "Notes / requirements",
                <textarea
                  id={`${prefix}-notes`}
                  rows={3}
                  value={values.notes}
                  onChange={(e) => change("notes", e.target.value)}
                  className={cn(leadControlClass, "w-full resize-y")}
                />,
              )}
            </div>
          )}
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-soft)] pt-3">
          <Button
            type="button"
            variant="outline"
            className="btn-compact"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            className="btn-compact"
            loading={saving}
          >
            {lead ? "Save changes" : "Create lead"}
          </Button>
        </div>
      </form>
    </DialogFrame>
  );
}

export function LeadDetailDialog({
  lead,
  onClose,
  onEdit,
  onDelete,
  onConvert,
  onQuote,
  onFollowup,
}: {
  lead: CRMLead;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onConvert: () => void;
  onQuote?: () => void;
  onFollowup?: () => void;
}) {
  const [activities, setActivities] = useState<CRMActivity[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const requestVersion = useRef(0);
  const loadActivities = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    try {
      const result = await crmApi.listActivities({ lead_id: lead.id });
      if (requestVersion.current === version) setActivities(result);
    } catch (reason) {
      if (requestVersion.current === version) {
        setActivities(null);
        setError(leadErrorMessage(reason, "Couldn't load lead activities."));
      }
    } finally {
      if (requestVersion.current === version) setLoading(false);
    }
  }, [lead.id]);
  useEffect(() => {
    void loadActivities();
    return () => {
      requestVersion.current++;
    };
  }, [loadActivities]);
  const addNote = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!note.trim() || saving) return;
    setSaving(true);
    setError("");
    try {
      const created = await crmApi.createActivity({
        lead_id: lead.id,
        activity_type: "Note",
        notes: note.trim(),
      });
      setNote("");
      setActivities((previous) => [created, ...(previous ?? [])]);
    } catch (reason) {
      setError(
        leadErrorMessage(reason, "Couldn't log this note. Please try again."),
      );
    } finally {
      setSaving(false);
    }
  };
  const createBooking = () => {
    const query = new URLSearchParams({
      sender_name: lead.full_name,
      sender_phone: lead.phone,
      sender_email: lead.email ?? "",
      receiver_country:
        lead.preferred_destination_countries?.split(",")[0].trim() ||
        "United Kingdom",
    });
    window.location.href = `/booking?${query.toString()}`;
  };
  return (
    <DialogFrame
      title={`${lead.full_name} · Lead 360`}
      subtitle="Contact details, opportunity context and interaction history."
      onClose={onClose}
      wide
      busy={saving}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Avatar name={lead.full_name} />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-[var(--text-primary)]">
              {lead.company_name || "Individual client"}
            </p>
            <p className="text-xs text-[var(--text-subtle)]">
              Owner: {lead.assigned_user_name || "Unassigned"}
            </p>
          </div>
          <Tag tone={stageTone(lead.pipeline_stage)}>{lead.pipeline_stage}</Tag>
          <Tag
            tone={
              TONES[
                lead.score_category === "Hot"
                  ? "red"
                  : lead.score_category === "Warm"
                    ? "amber"
                    : "sky"
              ]
            }
          >
            {lead.lead_score} pts · {lead.score_category}
          </Tag>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-[13px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <Phone size={14} aria-hidden="true" />
            {lead.phone}
          </span>
          <span className="inline-flex min-w-0 items-center gap-1.5 break-all">
            <Mail size={14} className="shrink-0" aria-hidden="true" />
            {lead.email || "No email added"}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            className="btn-compact"
            onClick={createBooking}
          >
            <Package size={14} aria-hidden="true" />
            Create booking
          </Button>
          {onQuote && (
            <Button variant="outline" className="btn-compact" onClick={onQuote}>
              Create quotation
            </Button>
          )}
          {onFollowup && (
            <Button
              variant="outline"
              className="btn-compact"
              onClick={onFollowup}
            >
              Schedule follow-up
            </Button>
          )}
          {lead.status !== "converted" && (
            <Button
              variant="outline"
              className="btn-compact"
              onClick={onConvert}
            >
              <UserCheck size={14} aria-hidden="true" />
              Convert to customer
            </Button>
          )}
          <Button variant="outline" className="btn-compact" onClick={onEdit}>
            <Pencil size={14} aria-hidden="true" />
            Edit lead
          </Button>
          <Button variant="outline" className="btn-compact" onClick={onDelete}>
            <Trash2 size={14} aria-hidden="true" />
            Delete lead
          </Button>
        </div>
        <dl className="grid grid-cols-2 gap-3 rounded-lg bg-[var(--bg-hover)] p-3 @xl:grid-cols-4">
          {[
            ["Source", lead.source || "—"],
            ["Stage", lead.pipeline_stage],
            [
              "Est. monthly shipments",
              num.format(lead.expected_monthly_shipments ?? 0),
            ],
            ["Est. monthly value", formatInr(lead.estimated_monthly_value)],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-[var(--text-subtle)]">{label}</dt>
              <dd className="mt-1 break-words text-[13px] font-medium tabular-nums text-[var(--text-primary)]">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <section className="border-t border-[var(--border-soft)] pt-4">
          <div className="mb-3 flex items-center gap-2.5">
            <IconChip icon={MessageSquare} tone="violet" />
            <h3 className="text-[15px] font-semibold">
              Activities & interaction timeline
            </h3>
          </div>
          <form onSubmit={addNote} className="mb-3 flex gap-2">
            <input
              aria-label="Activity note"
              placeholder="Add a call note or meeting takeaway"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={saving}
              className={cn(leadControlClass, "min-w-0 flex-1")}
            />
            <Button
              type="submit"
              variant="primary"
              className="btn-compact shrink-0"
              loading={saving}
              disabled={!note.trim()}
            >
              <Send size={14} aria-hidden="true" />
              Log
            </Button>
          </form>
          {error && (
            <div className="mb-3">
              <PanelError
                message={error}
                onRetry={() => void loadActivities()}
              />
            </div>
          )}
          {loading ? (
            <div aria-busy="true">
              <span className="sr-only" role="status">
                Loading activities
              </span>
              {[0, 1, 2].map((index) => (
                <div key={index} className="skeleton mb-2 h-14 w-full" />
              ))}
            </div>
          ) : (
            activities &&
            (activities.length === 0 ? (
              <PanelEmpty
                icon={MessageSquare}
                tone="violet"
                title="No activities recorded"
                description="Log a note after your next call or meeting to keep the team informed."
              />
            ) : (
              <ul className="max-h-64 divide-y divide-[var(--border-soft)] overflow-y-auto">
                {activities.map((activity) => (
                  <li key={activity.id} className="py-3">
                    <div className="mb-1 flex flex-wrap justify-between gap-2 text-xs text-[var(--text-subtle)]">
                      <span className="font-medium text-[var(--text-secondary)]">
                        {activity.activity_type} ·{" "}
                        {activity.user_name || "Team member"}
                      </span>
                      <time dateTime={activity.created_at}>
                        {formatLeadTimestamp(activity.created_at)}
                      </time>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-[13px] text-[var(--text-primary)]">
                      {activity.notes}
                    </p>
                  </li>
                ))}
              </ul>
            ))
          )}
        </section>
      </div>
    </DialogFrame>
  );
}

export function LeadConfirmationDialog({
  lead,
  kind,
  onClose,
  onConfirm,
}: {
  lead: CRMLead;
  kind: "delete" | "convert";
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const deleting = kind === "delete";
  const confirm = async () => {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await onConfirm();
    } catch (reason) {
      setError(
        leadErrorMessage(
          reason,
          `Couldn't ${kind} this lead. Please try again.`,
        ),
      );
    } finally {
      setSaving(false);
    }
  };
  return (
    <DialogFrame
      title={deleting ? "Delete lead" : "Convert lead into customer?"}
      subtitle={
        deleting
          ? "This action cannot be undone."
          : "Preserve the opportunity and its activity history."
      }
      onClose={onClose}
      busy={saving}
    >
      <div className="space-y-4">
        <IconChip
          icon={deleting ? Trash2 : UserCheck}
          tone={deleting ? "red" : "brand"}
          size="lg"
        />
        <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {deleting ? (
            <>
              Permanently delete <strong>{lead.full_name}</strong> ({lead.phone}
              )? All associated notes, tasks and follow-ups will also be
              removed.
            </>
          ) : (
            <>
              Link or create a registered customer account for{" "}
              <strong>{lead.full_name}</strong> ({lead.phone}), keeping all
              quotations and activity history.
            </>
          )}
        </p>
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-[13px] text-red-800 dark:bg-red-500/10 dark:text-red-300"
          >
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-soft)] pt-3">
          <Button
            type="button"
            variant="outline"
            className="btn-compact"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={deleting ? "danger" : "primary"}
            className={cn("btn-compact", deleting && "bg-red-600!")}
            loading={saving}
            onClick={() => void confirm()}
          >
            {deleting ? "Yes, delete" : "Confirm conversion"}
          </Button>
        </div>
      </div>
    </DialogFrame>
  );
}
