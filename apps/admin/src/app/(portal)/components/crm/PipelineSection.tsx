"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, RefreshCw, X } from "lucide-react";
import { Button } from "@uniex/shared-ui";
import { crmApi } from "@/lib/api";
import SectionCrmAIAssistant from "@/components/sales-crm/SectionCrmAIAssistant";
import { leadErrorMessage, type ScoreFilter } from "./leadModel";
import { STAGE_ORDER } from "./crmMetrics";
import {
  PipelineSkeleton,
  PipelineSummary,
  PipelineWorkspace,
} from "./PipelineWorkspace";
import {
  filterPipeline,
  pipelineLeads,
  type PipelineLead,
  type PipelineScope,
  type PipelineSort,
} from "./pipelineModel";

interface PipelineSectionProps {
  onNewLead: () => void;
  onStageLeads: (stage: string) => void;
}

export default function PipelineSection({
  onNewLead,
  onStageLeads,
}: PipelineSectionProps) {
  const [leads, setLeads] = useState<PipelineLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [moveErrors, setMoveErrors] = useState<Record<number, string>>({});
  const [pending, setPending] = useState<number[]>([]);
  const saving = useRef(new Set<number>());
  const requestVersion = useRef(0);
  const [search, setSearch] = useState("");
  const [score, setScore] = useState<ScoreFilter>("");
  const [scope, setScope] = useState<PipelineScope>("all");
  const [sort, setSort] = useState<PipelineSort>("recent");

  const loadPipeline = useCallback(() => {
    const version = ++requestVersion.current;
    return crmApi
      .getPipeline()
      .then((data) => {
        if (requestVersion.current === version)
          setLeads(pipelineLeads(data ?? {}));
      })
      .catch((reason: unknown) => {
        if (requestVersion.current === version)
          setError(
            leadErrorMessage(
              reason,
              "Unable to load the pipeline. Please check your connection.",
            ),
          );
      })
      .finally(() => {
        if (requestVersion.current === version) setLoading(false);
      });
  }, []);
  useEffect(() => {
    const requests = requestVersion;
    void loadPipeline();
    return () => {
      requests.current++;
    };
  }, [loadPipeline]);

  const refresh = () => {
    if (saving.current.size > 0) return;
    setLoading(true);
    setError("");
    setMoveErrors({});
    setSuccess("");
    void loadPipeline();
  };
  const clearFilters = () => {
    setSearch("");
    setScore("");
    setScope("all");
  };
  const filterSummary = (next: PipelineScope) => {
    clearFilters();
    setScope(next);
  };
  const visible = useMemo(
    () => filterPipeline(leads, search, score, scope, sort),
    [leads, search, score, scope, sort],
  );

  const moveStage = async (lead: PipelineLead, nextStage: string) => {
    if (
      saving.current.has(lead.id) ||
      Math.abs(
        STAGE_ORDER.indexOf(lead.pipeline_stage) -
          STAGE_ORDER.indexOf(nextStage),
      ) !== 1 ||
      !STAGE_ORDER.includes(nextStage)
    )
      return;
    saving.current.add(lead.id);
    setPending([...saving.current]);
    setSuccess("");
    setMoveErrors((previous) => {
      const next = { ...previous };
      delete next[lead.id];
      return next;
    });
    setLeads((previous) =>
      previous.map((item) =>
        item.id === lead.id ? { ...item, pipeline_stage: nextStage } : item,
      ),
    );
    try {
      const updated = await crmApi.updateLeadStage(lead.id, {
        pipeline_stage: nextStage,
      });
      setLeads((previous) =>
        previous.map((item) =>
          item.id === lead.id ? { ...item, ...updated } : item,
        ),
      );
      setSuccess(`${lead.full_name} moved to ${updated.pipeline_stage}.`);
    } catch (reason) {
      setLeads((previous) =>
        previous.map((item) => (item.id === lead.id ? lead : item)),
      );
      setMoveErrors((previous) => ({
        ...previous,
        [lead.id]: `${leadErrorMessage(reason, "Couldn't move this lead.")} Restored to ${lead.pipeline_stage}. Try the move again.`,
      }));
    } finally {
      saving.current.delete(lead.id);
      setPending([...saving.current]);
    }
  };

  return (
    <div className="crm-smooth flex min-w-0 flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Sales Pipeline
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            See where opportunities stand and move conversations toward a win.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="btn-compact"
            onClick={refresh}
            disabled={loading || pending.length > 0}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Refresh
          </Button>
          <Button
            variant="primary"
            className="btn-compact order-first sm:order-last"
            onClick={onNewLead}
          >
            <Plus size={14} aria-hidden="true" />
            Add lead
          </Button>
        </div>
      </header>
      {success && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-500/15 px-3 py-2 text-[13px] text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
        >
          {success}
          <button
            type="button"
            aria-label="Dismiss update"
            onClick={() => setSuccess("")}
            className="rounded-md p-1"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      {loading ? (
        <PipelineSkeleton />
      ) : error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 dark:border-red-500/30 dark:bg-red-500/10"
        >
          <p className="text-sm text-red-800 dark:text-red-300">{error}</p>
          <Button variant="outline" className="btn-compact" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : (
        <>
          <SectionCrmAIAssistant section="pipeline" onActionCompleted={refresh} />
          <PipelineSummary leads={leads} onScope={filterSummary} />
          <PipelineWorkspace
            leads={leads}
            visible={visible}
            search={search}
            score={score}
            scope={scope}
            sort={sort}
            pending={pending}
            errors={moveErrors}
            onSearch={setSearch}
            onScore={setScore}
            onScope={setScope}
            onSort={setSort}
            onClear={clearFilters}
            onMove={(lead, next) => void moveStage(lead, next)}
            onNew={onNewLead}
            onStageLeads={onStageLeads}
          />
        </>
      )}
    </div>
  );
}
