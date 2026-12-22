"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download, Plus, RefreshCw, X, Upload } from "lucide-react";
import { Button } from "@uniex/shared-ui";
import { crmApi, type CRMLead, type CrmStaffMember } from "@/lib/api";
import SectionCrmAIAssistant from "@/components/sales-crm/SectionCrmAIAssistant";
import { LeadsSkeleton, LeadsSummary, LeadsWorkspace } from "./LeadsWorkspace";
import {
  LeadConfirmationDialog,
  LeadDetailDialog,
  LeadFormDialog,
} from "./LeadDialogs";
import {
  EMPTY_COLUMN_FILTERS,
  leadErrorMessage,
  type LeadColumnFilters,
  type LeadFormValues,
  type LeadSort,
  type LeadSortKey,
  type ScoreFilter,
} from "./leadModel";
import { isConverted } from "./crmMetrics";

interface LeadsSectionProps {
  onOpenCreateQuote?: (lead: CRMLead) => void;
  onOpenCreateFollowup?: (lead: CRMLead) => void;
}

export default function LeadsSection({
  onOpenCreateQuote,
  onOpenCreateFollowup,
}: LeadsSectionProps) {
  const searchParams = useSearchParams();
  const urlStage = searchParams?.get("stage") ?? "";
  const urlSource = searchParams?.get("source") ?? "";
  const urlAction = searchParams?.get("action") ?? "";
  const urlLeadId = searchParams?.get("leadId") ?? "";
  const [syncedQuery, setSyncedQuery] = useState({
    stage: urlStage,
    source: urlSource,
    action: urlAction,
    leadId: urlLeadId,
  });
  const [leads, setLeads] = useState<CRMLead[]>([]);
  const [staff, setStaff] = useState<CrmStaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState(urlStage);
  const [source, setSource] = useState(urlSource);
  const [priority, setPriority] = useState("");
  const [assignedId, setAssignedId] = useState("");
  const [score, setScore] = useState<ScoreFilter>("");
  const [status, setStatus] = useState<"" | "open" | "converted">("");
  const [columns, setColumns] =
    useState<LeadColumnFilters>(EMPTY_COLUMN_FILTERS);
  const [sort, setSort] = useState<LeadSort>({
    key: "lead_score",
    dir: "desc",
  });
  const [selectedLead, setSelectedLead] = useState<CRMLead | null>(null);
  const [editingLead, setEditingLead] = useState<CRMLead | null>(null);
  const [deletingLead, setDeletingLead] = useState<CRMLead | null>(null);
  const [showAdd, setShowAdd] = useState(urlAction === "new");
  const [showConvert, setShowConvert] = useState(false);
  const [savingStages, setSavingStages] = useState<number[]>([]);
  const pendingStages = useRef(new Set<number>());
  const loadVersion = useRef(0);

  // CSV import
  const [importingCsv, setImportingCsv] = useState(false);
  const [importResult, setImportResult] = useState<{ message: string; errors: { row: number; error: string }[] } | null>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingCsv(true);
    setImportResult(null);
    try {
      const result = await crmApi.importLeadsCsv(file);
      setImportResult({ message: result.message, errors: result.errors });
      if (result.imported > 0) refreshLeads();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'CSV import failed';
      setImportResult({ message: msg, errors: [] });
    } finally {
      setImportingCsv(false);
      if (csvInputRef.current) csvInputRef.current.value = '';
    }
  };

  if (
    syncedQuery.stage !== urlStage ||
    syncedQuery.source !== urlSource ||
    syncedQuery.action !== urlAction ||
    syncedQuery.leadId !== urlLeadId
  ) {
    setSyncedQuery({ stage: urlStage, source: urlSource, action: urlAction, leadId: urlLeadId });
    setStage(urlStage);
    setSource(urlSource);
    if (urlAction === "new") setShowAdd(true);
  }

  const loadLeads = useCallback(() => {
    const version = ++loadVersion.current;
    return Promise.all([
      crmApi.listLeads(),
      crmApi.listStaff().catch(() => [] as CrmStaffMember[]),
    ])
      .then(([data, staffRows]) => {
        if (loadVersion.current === version) {
          setLeads(data);
          setStaff(staffRows);
          if (urlLeadId) {
            const match = data.find((item) => String(item.id) === urlLeadId);
            if (match) setSelectedLead(match);
          }
        }
      })
      .catch((reason: unknown) => {
        if (loadVersion.current === version)
          setLoadError(
            leadErrorMessage(
              reason,
              "Unable to load leads. Please check your connection.",
            ),
          );
      })
      .finally(() => {
        if (loadVersion.current === version) setLoading(false);
      });
  }, [urlLeadId]);

  useEffect(() => {
    const requests = loadVersion;
    void loadLeads();
    return () => {
      requests.current++;
    };
  }, [loadLeads]);

  const refreshLeads = () => {
    setLoading(true);
    setLoadError("");
    void loadLeads();
  };

  const clearFilters = () => {
    setSearch("");
    setStage("");
    setSource("");
    setPriority("");
    setAssignedId("");
    setScore("");
    setStatus("");
    setColumns(EMPTY_COLUMN_FILTERS);
  };
  const filterSummary = (
    filter: "all" | "hot" | "qualified" | "converted" | "open",
  ) => {
    clearFilters();
    if (filter === "hot") setScore("Hot");
    if (filter === "qualified") setStage("Qualified");
    if (filter === "converted") setStatus("converted");
    if (filter === "open") setStatus("open");
  };
  const visible = useMemo(() => {
    const includes = (value: string | null | undefined, query: string) =>
      (value ?? "").toLowerCase().includes(query.trim().toLowerCase());
    const filtered = leads.filter((lead) => {
      if (
        search.trim() &&
        ![
          lead.full_name,
          lead.company_name,
          lead.phone,
          lead.email,
          lead.city,
          lead.origin_country,
          lead.destination_country,
          lead.preferred_destination_countries,
          lead.preferred_service,
        ].some((value) => includes(value, search))
      )
        return false;
      if (stage && lead.pipeline_stage !== stage) return false;
      if (source && lead.source !== source) return false;
      if (priority && (lead.priority || "medium").toLowerCase() !== priority.toLowerCase()) return false;
      if (assignedId && String(lead.assigned_user_id ?? "") !== assignedId) return false;
      if (score && lead.score_category !== score) return false;
      if (
        status === "open" &&
        (isConverted(lead) || lead.pipeline_stage === "Lost")
      )
        return false;
      if (status === "converted" && !isConverted(lead)) return false;
      if (
        columns.name &&
        ![lead.full_name, lead.company_name].some((value) =>
          includes(value, columns.name),
        )
      )
        return false;
      if (
        columns.contact &&
        ![lead.phone, lead.email].some((value) =>
          includes(value, columns.contact),
        )
      )
        return false;
      if (columns.source && !includes(lead.source, columns.source))
        return false;
      if (
        columns.score &&
        !includes(`${lead.lead_score} ${lead.score_category}`, columns.score)
      )
        return false;
      if (columns.stage && !includes(lead.pipeline_stage, columns.stage))
        return false;
      if (
        columns.value &&
        !includes(String(lead.estimated_monthly_value ?? 0), columns.value)
      )
        return false;
      return true;
    });
    if (!sort) return filtered;
    return filtered.sort((a, b) => {
      const first = a[sort.key];
      const second = b[sort.key];
      const comparison =
        typeof first === "number" && typeof second === "number"
          ? first - second
          : String(first ?? "").localeCompare(String(second ?? ""), "en", {
              sensitivity: "base",
            });
      return sort.dir === "asc" ? comparison : -comparison;
    });
  }, [leads, search, stage, source, score, status, columns, sort]);
  const handleSort = (key: LeadSortKey) =>
    setSort((current) =>
      !current || current.key !== key
        ? { key, dir: "asc" }
        : current.dir === "asc"
          ? { key, dir: "desc" }
          : null,
    );

  const replaceLead = (lead: CRMLead) => {
    setLeads((previous) =>
      previous.map((item) => (item.id === lead.id ? lead : item)),
    );
    setSelectedLead((previous) => (previous?.id === lead.id ? lead : previous));
  };
  const changeStage = async (lead: CRMLead, newStage: string) => {
    if (pendingStages.current.has(lead.id)) return;
    pendingStages.current.add(lead.id);
    setSavingStages([...pendingStages.current]);
    setActionError("");
    replaceLead({ ...lead, pipeline_stage: newStage });
    try {
      const updated = await crmApi.updateLeadStage(lead.id, {
        pipeline_stage: newStage,
      });
      replaceLead(updated);
    } catch (reason) {
      replaceLead(lead);
      setActionError(
        leadErrorMessage(
          reason,
          `Couldn't update ${lead.full_name}'s stage. The previous stage has been restored.`,
        ),
      );
    } finally {
      pendingStages.current.delete(lead.id);
      setSavingStages([...pendingStages.current]);
    }
  };
  const saveLead = async (values: LeadFormValues, lead?: CRMLead) => {
    const payload = {
      full_name: values.full_name.trim(),
      phone: values.phone.trim(),
      email: values.email.trim() || undefined,
      company_name: values.company_name.trim() || undefined,
      address: values.address.trim() || undefined,
      city: values.city.trim() || undefined,
      origin_country: values.origin_country.trim() || "India",
      destination_country: values.destination_country.trim() || undefined,
      preferred_destination_countries: values.preferred_destination_countries.trim() || undefined,
      business_type: values.business_type || undefined,
      preferred_service: values.preferred_service || "Standard Express",
      expected_shipment_volume: values.expected_shipment_volume || 1,
      expected_monthly_shipments: values.expected_monthly_shipments || 5,
      estimated_monthly_value: values.estimated_monthly_value || 0,
      source: values.source,
      pipeline_stage: values.pipeline_stage,
      priority: values.priority,
      assigned_user_id: values.assigned_user_id ? Number(values.assigned_user_id) : undefined,
      next_follow_up_at: values.next_follow_up_at ? `${values.next_follow_up_at}T10:00:00` : undefined,
      notes: [values.notes.trim(), values.shipment_frequency ? `Frequency: ${values.shipment_frequency}` : ""].filter(Boolean).join(" | ") || undefined,
    };
    if (lead) {
      const updated = await crmApi.updateLead(lead.id, payload);
      replaceLead(updated);
      setEditingLead(null);
      setSuccess("Lead updated.");
    } else {
      const created = await crmApi.createLead({ ...payload, reject_duplicates: true });
      setLeads((previous) => [created, ...previous]);
      setShowAdd(false);
      setSuccess("Lead created.");
    }
  };
  const assignLead = async (lead: CRMLead, assignedUserId: number | null) => {
    try {
      const updated = await crmApi.assignLead(lead.id, { assigned_user_id: assignedUserId });
      replaceLead(updated);
      setSuccess(`Updated owner for ${updated.full_name}.`);
    } catch (reason) {
      setActionError(leadErrorMessage(reason, "Could not assign lead."));
    }
  };
  const exportCsv = () => {
    const header = ["ID", "Company", "Contact", "Phone", "Email", "Source", "Service", "Origin", "Destination", "Shipments/mo", "Est Value INR", "Owner", "Stage", "Priority", "Next Follow-up", "Created"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = visible.map((l) => [
      l.id, l.company_name || "", l.full_name, l.phone, l.email || "", l.source,
      l.preferred_service || "", l.city || l.origin_country || "", l.destination_country || l.preferred_destination_countries || "",
      l.expected_monthly_shipments ?? 0, l.estimated_monthly_value ?? 0, l.assigned_user_name || "Unassigned",
      l.pipeline_stage, l.priority || "medium", l.next_follow_up_at?.slice(0, 10) || "", l.created_at?.slice(0, 10) || "",
    ].map(esc).join(","));
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `uniex-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const deleteLead = async () => {
    if (!deletingLead) return;
    await crmApi.deleteLead(deletingLead.id);
    setLeads((previous) =>
      previous.filter((lead) => lead.id !== deletingLead.id),
    );
    setSelectedLead((previous) =>
      previous?.id === deletingLead.id ? null : previous,
    );
    setDeletingLead(null);
    setSuccess("Lead deleted.");
  };
  const convertLead = async (existingCustomerId?: number) => {
    if (!selectedLead) return;
    const result = await crmApi.convertLead(selectedLead.id, {
      create_new_customer: !existingCustomerId,
      reuse_existing_if_matched: true,
      existing_customer_id: existingCustomerId,
      customer_name: selectedLead.full_name,
      customer_phone: selectedLead.phone,
      customer_email: selectedLead.email || undefined,
      company_name: selectedLead.company_name || undefined,
      business_type: selectedLead.business_type || undefined,
    });
    replaceLead({
      ...selectedLead,
      status: "converted",
      pipeline_stage: "Won",
      converted_customer_id: result.customer_id,
    });
    setShowConvert(false);
    setSelectedLead(null);
    setSuccess(result.message || "Lead converted to customer.");
  };

  return (
    <div className="crm-smooth flex min-w-0 flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Leads & Prospects
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Find opportunities, keep conversations moving and turn leads into
            customers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="btn-compact"
            disabled={loading || savingStages.length > 0}
            onClick={refreshLeads}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Refresh
          </Button>
          <Button
            variant="outline"
            className="btn-compact"
            disabled={visible.length === 0}
            onClick={exportCsv}
          >
            <Download size={14} aria-hidden="true" />
            Export CSV
          </Button>
          <Button
            variant="outline"
            className="btn-compact"
            disabled={importingCsv}
            onClick={() => csvInputRef.current?.click()}
          >
            <Upload size={14} aria-hidden="true" />
            {importingCsv ? 'Importing…' : 'Import CSV'}
          </Button>
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleCsvImport}
          />
          <Button
            variant="primary"
            className="btn-compact order-first sm:order-last"
            onClick={() => setShowAdd(true)}
          >
            <Plus size={14} aria-hidden="true" />
            Add lead
          </Button>
        </div>
      </header>

      {importResult && (
        <div className={`flex items-start justify-between gap-3 rounded-lg px-4 py-3 text-[13px] ${importResult.errors.length > 0 ? 'bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-300' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300'}`}>
          <div>
            <p className="font-medium">{importResult.message}</p>
            {importResult.errors.length > 0 && (
              <ul className="mt-1 text-xs space-y-0.5">
                {importResult.errors.slice(0, 5).map((e, i) => <li key={i}>Row {e.row}: {e.error}</li>)}
                {importResult.errors.length > 5 && <li>…and {importResult.errors.length - 5} more</li>}
              </ul>
            )}
            <p className="mt-1.5 text-[11px] opacity-70">Expected columns: name, phone, email, company, source, notes, lead_score</p>
          </div>
          <button type="button" onClick={() => setImportResult(null)} className="rounded-md p-1 shrink-0">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      {success && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300"
        >
          <p>{success}</p>
          <button
            type="button"
            aria-label="Dismiss confirmation"
            onClick={() => setSuccess("")}
            className="rounded-md p-1"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      {actionError && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-4 py-3 text-[13px] text-red-800 dark:bg-red-500/10 dark:text-red-300"
        >
          {actionError}
        </p>
      )}
      {loading ? (
        <LeadsSkeleton />
      ) : loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 dark:border-red-500/30 dark:bg-red-500/10"
        >
          <p className="text-sm text-red-800 dark:text-red-300">{loadError}</p>
          <Button
            variant="outline"
            className="btn-compact"
            onClick={refreshLeads}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          <SectionCrmAIAssistant section="leads" contextId={selectedLead?.id} onActionCompleted={() => void loadLeads()} />
          <LeadsSummary leads={leads} onFilter={filterSummary} />
          <LeadsWorkspace
            leads={leads}
            visible={visible}
            staff={staff}
            search={search}
            stage={stage}
            source={source}
            priority={priority}
            assignedId={assignedId}
            score={score}
            status={status}
            columns={columns}
            sort={sort}
            savingStages={savingStages}
            onSearch={setSearch}
            onStage={setStage}
            onSource={setSource}
            onPriority={setPriority}
            onAssignedId={setAssignedId}
            onScore={setScore}
            onStatus={setStatus}
            onColumns={setColumns}
            onSort={handleSort}
            onSetSort={setSort}
            onClear={clearFilters}
            onOpen={setSelectedLead}
            onEdit={setEditingLead}
            onDelete={setDeletingLead}
            onNew={() => setShowAdd(true)}
            onChangeStage={(lead, next) => void changeStage(lead, next)}
            onAssignLead={(lead, uid) => void assignLead(lead, uid)}
          />
        </>
      )}
      {showAdd && (
        <LeadFormDialog
          staff={staff}
          onClose={() => setShowAdd(false)}
          onSave={(values) => saveLead(values)}
        />
      )}
      {editingLead && (
        <LeadFormDialog
          key={editingLead.id}
          lead={editingLead}
          staff={staff}
          onClose={() => setEditingLead(null)}
          onSave={(values) => saveLead(values, editingLead)}
        />
      )}
      {selectedLead && !showConvert && (
        <LeadDetailDialog
          key={selectedLead.id}
          lead={selectedLead}
          onClose={() => setSelectedLead(null)}
          onEdit={() => {
            setEditingLead(selectedLead);
            setSelectedLead(null);
          }}
          onDelete={() => {
            setDeletingLead(selectedLead);
            setSelectedLead(null);
          }}
          onConvert={() => setShowConvert(true)}
          onQuote={
            onOpenCreateQuote
              ? () => {
                  onOpenCreateQuote(selectedLead);
                  setSelectedLead(null);
                }
              : undefined
          }
          onFollowup={
            onOpenCreateFollowup
              ? () => {
                  onOpenCreateFollowup(selectedLead);
                  setSelectedLead(null);
                }
              : undefined
          }
        />
      )}
      {showConvert && selectedLead && (
        <LeadConfirmationDialog
          lead={selectedLead}
          kind="convert"
          onClose={() => setShowConvert(false)}
          onConfirm={convertLead}
        />
      )}
      {deletingLead && (
        <LeadConfirmationDialog
          lead={deletingLead}
          kind="delete"
          onClose={() => setDeletingLead(null)}
          onConfirm={deleteLead}
        />
      )}
    </div>
  );
}
