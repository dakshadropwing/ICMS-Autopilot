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
  AlertTriangle,
} from "lucide-react";
import { Button, cn } from "@uniex/shared-ui";
import { useRouter } from "next/navigation";
import { crmApi, type CRMActivity, type CRMLead, type CrmStaffMember, type LeadDuplicateMatch } from "@/lib/api";
import DialogFrame from "./CrmDialogFrame";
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
  BUSINESS_TYPES,
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STAGES,
  LOGISTICS_SERVICES,
  SHIPMENT_FREQUENCIES,
  leadFormValues,
  validateLeadForm,
  leadErrorMessage,
  formatLeadTimestamp,
  type LeadFormValues,
} from "./leadModel";
import { leadControlClass } from "./LeadsWorkspace";

export function LeadFormDialog({
  lead,
  staff = [],
  onClose,
  onSave,
}: {
  lead?: CRMLead;
  staff?: CrmStaffMember[];
  onClose: () => void;
  onSave: (values: LeadFormValues) => Promise<void>;
}) {
  const [values, setValues] = useState(() => leadFormValues(lead));
  const [errors, setErrors] = useState<
    Partial<Record<keyof LeadFormValues, string>>
  >({});
  const [duplicates, setDuplicates] = useState<LeadDuplicateMatch[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const prefix = lead ? `edit-lead-${lead.id}` : "new-lead";

  const checkDuplicates = async (nextValues: LeadFormValues) => {
    if (!nextValues.phone.trim() && !nextValues.email.trim() && !nextValues.company_name.trim()) {
      setDuplicates([]);
      return;
    }
    try {
      const res = await crmApi.checkLeadDuplicates({
        phone: nextValues.phone.trim() || undefined,
        email: nextValues.email.trim() || undefined,
        company_name: nextValues.company_name.trim() || undefined,
        exclude_lead_id: lead?.id,
      });
      setDuplicates(res.matches || []);
    } catch {
      /* non-fatal hint */
    }
  };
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
        {duplicates.length > 0 && (
          <div
            data-testid="lead-duplicate-warning"
            role="status"
            className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle size={14} aria-hidden="true" />
              <span>Potential duplicate lead(s) detected:</span>
            </div>
            <ul className="mt-1 space-y-0.5 pl-5 list-disc">
              {duplicates.map((d) => (
                <li key={d.id}>
                  #{d.id} {d.full_name} ({d.company_name || d.phone}) · {d.pipeline_stage} — {d.match_reason}
                </li>
              ))}
            </ul>
          </div>
        )}
        <fieldset
          disabled={saving}
          className="grid grid-cols-1 gap-3 @lg:grid-cols-2"
        >
          {field(
            "company_name",
            "Company or individual name",
            input("company_name", "text", "e.g. ABC Exports"),
          )}
          {field(
            "full_name",
            "Contact person *",
            input("full_name", "text", "e.g. Ramesh Patel"),
          )}
          <div onBlur={() => void checkDuplicates(values)}>
            {field(
              "phone",
              "Phone number *",
              input("phone", "tel", "+91 98765 43210"),
            )}
          </div>
          <div onBlur={() => void checkDuplicates(values)}>
            {field(
              "email",
              "Email address",
              input("email", "email", "client@company.com"),
            )}
          </div>
          {field(
            "city",
            "City / pickup hub",
            input("city", "text", "e.g. Mumbai"),
          )}
          {field(
            "address",
            "Address",
            input("address", "text", "Street / industrial estate"),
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
          {field(
            "business_type",
            "Business type",
            <select
              id={`${prefix}-business_type`}
              value={values.business_type}
              onChange={(e) => change("business_type", e.target.value)}
              className={cn(leadControlClass, "w-full")}
            >
              {BUSINESS_TYPES.map((bt) => (
                <option key={bt} value={bt}>
                  {bt[0].toUpperCase() + bt.slice(1)}
                </option>
              ))}
            </select>,
          )}
          {field(
            "preferred_service",
            "Required logistics service",
            <select
              id={`${prefix}-preferred_service`}
              value={values.preferred_service}
              onChange={(e) => change("preferred_service", e.target.value)}
              className={cn(leadControlClass, "w-full")}
            >
              {LOGISTICS_SERVICES.map((svc) => (
                <option key={svc} value={svc}>
                  {svc}
                </option>
              ))}
            </select>,
          )}
          {field(
            "origin_country",
            "Origin country",
            input("origin_country", "text", "India"),
          )}
          {field(
            "destination_country",
            "Primary destination",
            input("destination_country", "text", "e.g. UAE / Dubai"),
          )}
          {field(
            "preferred_destination_countries",
            "Destination lanes",
            input("preferred_destination_countries", "text", "e.g. UAE, USA, UK"),
          )}
          {field(
            "expected_monthly_shipments",
            "Expected shipments / month",
            input("expected_monthly_shipments", "number"),
          )}
          {field(
            "expected_shipment_volume",
            "Expected weight volume (KG)",
            input("expected_shipment_volume", "number"),
          )}
          {field(
            "shipment_frequency",
            "Shipment frequency",
            <select
              id={`${prefix}-shipment_frequency`}
              value={values.shipment_frequency}
              onChange={(e) => change("shipment_frequency", e.target.value)}
              className={cn(leadControlClass, "w-full")}
            >
              {SHIPMENT_FREQUENCIES.map((freq) => (
                <option key={freq} value={freq}>
                  {freq}
                </option>
              ))}
            </select>,
          )}
          {field(
            "estimated_monthly_value",
            "Est. monthly value (₹)",
            input("estimated_monthly_value", "number"),
          )}
          {field(
            "assigned_user_id",
            "Assigned sales employee",
            <select
              id={`${prefix}-assigned_user_id`}
              value={values.assigned_user_id}
              onChange={(e) => change("assigned_user_id", e.target.value)}
              className={cn(leadControlClass, "w-full")}
            >
              <option value="">Unassigned</option>
              {staff.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.full_name} ({m.role})
                </option>
              ))}
            </select>,
          )}
          {field(
            "priority",
            "Priority",
            <select
              id={`${prefix}-priority`}
              value={values.priority}
              onChange={(e) => change("priority", e.target.value)}
              className={cn(leadControlClass, "w-full")}
            >
              {LEAD_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {priority[0].toUpperCase() + priority.slice(1)}
                </option>
              ))}
            </select>,
          )}
          {field(
            "next_follow_up_at",
            "Follow-up date",
            input("next_follow_up_at", "date"),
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
          <div className="@lg:col-span-2">
            {field(
              "notes",
              "Customer requirements & notes",
              <textarea
                id={`${prefix}-notes`}
                rows={3}
                value={values.notes}
                placeholder="Requirements, commodities, SLA targets..."
                onChange={(e) => change("notes", e.target.value)}
                className={cn(leadControlClass, "w-full resize-y")}
              />,
            )}
          </div>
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
  const router = useRouter();
  const [activities, setActivities] = useState<CRMActivity[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const requestVersion = useRef(0);
  const loadActivities = useCallback(() => {
    const version = ++requestVersion.current;
    return crmApi
      .listActivities({ lead_id: lead.id })
      .then((result) => {
        if (requestVersion.current === version) setActivities(result);
      })
      .catch((reason: unknown) => {
        if (requestVersion.current === version) {
          setActivities(null);
          setError(leadErrorMessage(reason, "Couldn't load lead activities."));
        }
      })
      .finally(() => {
        if (requestVersion.current === version) setLoading(false);
      });
  }, [lead.id]);
  useEffect(() => {
    const requests = requestVersion;
    void loadActivities();
    return () => {
      requests.current++;
    };
  }, [loadActivities]);
  const retryActivities = () => {
    setLoading(true);
    setError("");
    void loadActivities();
  };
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
    router.push(`/booking?${query.toString()}`);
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
            ["Lead ID", `#${lead.id}`],
            ["Source", lead.source || "—"],
            ["Stage", lead.pipeline_stage],
            ["Priority", (lead.priority || "medium").toUpperCase()],
            ["Service", lead.preferred_service || "Standard Express"],
            [
              "Origin -> Dest",
              `${lead.city || lead.origin_country || "India"} -> ${lead.destination_country || lead.preferred_destination_countries || "—"}`,
            ],
            [
              "Est. volume",
              `${num.format(lead.expected_monthly_shipments ?? 0)}/mo · ${lead.expected_shipment_volume ?? 1} kg`,
            ],
            ["Est. value", formatInr(lead.estimated_monthly_value)],
            [
              "Next follow-up",
              lead.next_follow_up_at ? lead.next_follow_up_at.slice(0, 10) : "Not scheduled",
            ],
            ["Created", formatLeadTimestamp(lead.created_at)],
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
              <PanelError message={error} onRetry={retryActivities} />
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
  onConfirm: (existingCustomerId?: number) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [matchedCustomer, setMatchedCustomer] = useState<{
    id: number;
    full_name: string | null;
    company_name?: string | null;
    email: string;
    matched_on: string[];
  } | null>(null);
  const [reuseExisting, setReuseExisting] = useState(true);
  const deleting = kind === "delete";

  useEffect(() => {
    if (deleting) return;
    let alive = true;
    crmApi
      .checkCustomerDuplicates?.({
        email: lead.email || undefined,
        phone: lead.phone || undefined,
        company_name: lead.company_name || undefined,
        full_name: lead.full_name || undefined,
      })
      .then((res) => {
        if (alive && res?.has_duplicates && res.matches.length > 0) {
          setMatchedCustomer(res.matches[0]);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [deleting, lead.email, lead.phone, lead.company_name, lead.full_name]);

  const confirm = async () => {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await onConfirm(matchedCustomer && reuseExisting ? matchedCustomer.id : undefined);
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
          : "Preserve the opportunity, quotations, and activity history."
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
              <strong>{lead.company_name || lead.full_name}</strong> ({lead.phone}), keeping all
              quotations and activity history.
            </>
          )}
        </p>
        {!deleting && matchedCustomer && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 space-y-2">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle size={14} />
              <span>
                Existing Customer Match (#{matchedCustomer.id} {matchedCustomer.company_name || matchedCustomer.full_name} · {matchedCustomer.email})
              </span>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={reuseExisting}
                onChange={(e) => setReuseExisting(e.target.checked)}
              />
              <span>Reuse existing customer record (avoid creating duplicate)</span>
            </label>
          </div>
        )}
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
            {deleting ? "Yes, delete" : matchedCustomer && reuseExisting ? "Link Existing Customer" : "Confirm conversion"}
          </Button>
        </div>
      </div>
    </DialogFrame>
  );
}
