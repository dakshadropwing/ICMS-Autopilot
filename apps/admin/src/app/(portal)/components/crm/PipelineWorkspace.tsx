"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Flame,
  IndianRupee,
  Layers,
  Search,
  Users,
  XCircle,
  X,
} from "lucide-react";
import { Button, cn } from "@uniex/shared-ui";
import {
  Avatar,
  FilterChip,
  IconChip,
  Panel,
  PanelEmpty,
  Tag,
  TONES,
  formatInr,
  num,
  stageTone,
  type Tone,
} from "./CrmDashboardPanels";
import { STAGE_ORDER } from "./crmMetrics";
import type { ScoreFilter } from "./leadModel";
import {
  pipelineTotals,
  scopeIncludes,
  type PipelineLead,
  type PipelineScope,
  type PipelineSort,
} from "./pipelineModel";

const controlClass =
  "min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]";

export function PipelineSummary({
  leads,
  onScope,
}: {
  leads: PipelineLead[];
  onScope: (scope: PipelineScope) => void;
}) {
  const totals = pipelineTotals(leads);
  const cells = [
    {
      label: "All opportunities",
      value: num.format(totals.total),
      note: "Across all eight stages",
      scope: "all" as const,
      icon: Users,
      tone: "sky" as Tone,
    },
    {
      label: "Open leads",
      value: num.format(totals.open),
      note: "Conversations in progress",
      scope: "open" as const,
      icon: Layers,
      tone: "indigo" as Tone,
    },
    {
      label: "Won",
      value: num.format(totals.won),
      note: "Won stage",
      scope: "won" as const,
      icon: BadgeCheck,
      tone: "brand" as Tone,
    },
    {
      label: "Lost",
      value: num.format(totals.lost),
      note: "Lost stage",
      scope: "lost" as const,
      icon: XCircle,
      tone: "red" as Tone,
    },
    {
      label: "Open pipeline value",
      value: formatInr(totals.openValue),
      note: "Estimated monthly value",
      scope: "open" as const,
      icon: IndianRupee,
      tone: "brand" as Tone,
    },
  ];
  return (
    <div className="crm-smooth @container">
      <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] @5xl:grid-cols-5">
        {cells.map((cell, index) => (
          <li
            key={cell.label}
            className={cn(
              "min-w-0",
              index === 4 && "col-span-2 @5xl:col-span-1",
            )}
          >
            <button
              type="button"
              onClick={() => onScope(cell.scope)}
              aria-label={`Filter ${cell.label.toLowerCase()}`}
              className={cn(
                "flex h-full w-full cursor-pointer flex-col px-4 py-4 text-left focus-visible:relative focus-visible:z-10",
                index === 4
                  ? "bg-gradient-to-br from-[#1d5a28] to-[#2a7c39] text-white hover:brightness-110"
                  : cn(
                      TONES[cell.tone].tint,
                      "hover:brightness-95 dark:hover:brightness-125",
                    ),
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "text-[11px] font-semibold uppercase tracking-wide",
                    index === 4 ? "text-white/80" : "text-[var(--text-subtle)]",
                  )}
                >
                  {cell.label}
                </span>
                {index === 4 ? (
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20">
                    <IndianRupee size={16} aria-hidden="true" />
                  </span>
                ) : (
                  <IconChip icon={cell.icon} tone={cell.tone} />
                )}
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums">
                {cell.value}
              </span>
              <span
                className={cn(
                  "mt-2 text-xs font-medium",
                  index === 4 ? "text-white/80" : TONES[cell.tone].text,
                )}
              >
                {cell.note}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface WorkspaceProps {
  leads: PipelineLead[];
  visible: PipelineLead[];
  search: string;
  score: ScoreFilter;
  scope: PipelineScope;
  sort: PipelineSort;
  pending: number[];
  errors: Record<number, string>;
  onSearch: (value: string) => void;
  onScore: (value: ScoreFilter) => void;
  onScope: (value: PipelineScope) => void;
  onSort: (value: PipelineSort) => void;
  onClear: () => void;
  onMove: (lead: PipelineLead, stage: string) => void;
  onNew: () => void;
  onStageLeads: (stage: string) => void;
}

function PipelineOpportunity({
  lead,
  pending,
  error,
  onMove,
  onNode,
}: {
  lead: PipelineLead;
  pending: boolean;
  error?: string;
  onMove: (stage: string) => void;
  onNode: (node: HTMLLIElement | null) => void;
}) {
  const router = useRouter();
  const rank = STAGE_ORDER.indexOf(lead.pipeline_stage);
  const previous = STAGE_ORDER[rank - 1];
  const next = STAGE_ORDER[rank + 1];
  const tone =
    lead.score_category === "Hot"
      ? TONES.red
      : lead.score_category === "Warm"
        ? TONES.amber
        : TONES.sky;
  return (
    <li
      ref={onNode}
      tabIndex={-1}
      aria-label={lead.full_name}
      className="rounded-lg px-2 py-3 hover:bg-[var(--bg-hover)]"
      aria-busy={pending}
    >
      <div className="flex items-start gap-2.5">
        <Avatar name={lead.full_name} />
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => router.push(`/crm/leads?leadId=${lead.id}`)}
            className="break-words text-left text-[13px] font-semibold leading-snug text-[var(--text-primary)] hover:text-[var(--brand-primary)] hover:underline cursor-pointer"
          >
            {lead.full_name}
          </button>
          <p
            className="mt-0.5 truncate text-xs text-[var(--text-subtle)]"
            title={lead.company_name ?? undefined}
          >
            {lead.company_name || "Individual client"}
          </p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <Tag tone={tone}>
          {num.format(lead.lead_score)} · {lead.score_category}
        </Tag>
        <span
          className="text-[13px] font-semibold tabular-nums text-[var(--text-primary)]"
          title="Estimated monthly value"
        >
          {formatInr(lead.estimated_monthly_value)}
        </span>
      </div>
      <p className="mt-2 text-xs tabular-nums text-[var(--text-secondary)]">
        {lead.phone || "—"}
      </p>
      <p className="mt-0.5 truncate text-xs text-[var(--text-subtle)]">
        Owner: {lead.assigned_user_name || "Unassigned"}
      </p>
      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label={`Move ${lead.full_name} to previous stage${previous ? `: ${previous}` : ""}`}
          title={previous ? `Previous: ${previous}` : "First stage"}
          disabled={pending || !previous}
          onClick={() => previous && onMove(previous)}
          className="inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft size={14} aria-hidden="true" /> Back
        </button>
        {pending ? (
          <span className="text-xs text-[var(--text-subtle)]" role="status">
            Saving…
          </span>
        ) : (
          <span className="sr-only">Current stage: {lead.pipeline_stage}</span>
        )}
        <button
          type="button"
          aria-label={`Move ${lead.full_name} to next stage${next ? `: ${next}` : ""}`}
          title={next ? `Next: ${next}` : "Last stage"}
          disabled={pending || !next}
          onClick={() => next && onMove(next)}
          className={cn(
            "inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-40",
            TONES.brand.text,
          )}
        >
          Next <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
      {error && (
        <p
          role="alert"
          className="mt-2 rounded-md bg-red-50 p-2 text-xs leading-relaxed text-red-800 dark:bg-red-500/10 dark:text-red-300"
        >
          {error}
        </p>
      )}
    </li>
  );
}

export function PipelineWorkspace(props: WorkspaceProps) {
  const rail = useRef<HTMLDivElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const columns = useRef(new Map<string, HTMLElement>());
  const opportunities = useRef(new Map<number, HTMLLIElement>());
  const movingFocus = useRef<number | null>(null);
  const [activeStage, setActiveStage] = useState("New");
  const stages = STAGE_ORDER.filter((stage) =>
    scopeIncludes(stage, props.scope),
  );
  const active = stages.includes(activeStage) ? activeStage : stages[0];
  const grouped = useMemo(
    () =>
      new Map(
        STAGE_ORDER.map((stage) => [
          stage,
          props.visible.filter((lead) => lead.pipeline_stage === stage),
        ]),
      ),
    [props.visible],
  );
  useEffect(() => {
    const id = movingFocus.current;
    if (id === null) return;
    const item = opportunities.current.get(id);
    const container = rail.current;
    if (item && container) {
      const rect = item.getBoundingClientRect();
      const bounds = container.getBoundingClientRect();
      if (rect.left < bounds.left || rect.right > bounds.right)
        container.scrollLeft += rect.left - bounds.left;
      item.focus({ preventScroll: true });
    } else {
      (container ?? searchField.current)?.focus({ preventScroll: true });
    }
    if (!props.pending.includes(id)) movingFocus.current = null;
  }, [props.visible, props.pending]);
  const jumpTo = (stage: string) => {
    setActiveStage(stage);
    const column = columns.current.get(stage);
    if (rail.current && column) {
      rail.current.scrollLeft +=
        column.getBoundingClientRect().left -
        rail.current.getBoundingClientRect().left;
      column.focus({ preventScroll: true });
    }
  };
  const filtered = !!props.search || !!props.score || props.scope !== "all";
  const scores: { value: ScoreFilter; label: string; tone: Tone }[] = [
    { value: "", label: "All", tone: "slate" },
    { value: "Hot", label: "Hot", tone: "red" },
    { value: "Warm", label: "Warm", tone: "amber" },
    { value: "Cold", label: "Cold", tone: "sky" },
  ];
  return (
    <Panel
      title="Pipeline board"
      style="pipeline"
      action={
        <span
          role="status"
          className="shrink-0 text-xs tabular-nums text-[var(--text-subtle)]"
        >
          {num.format(props.visible.length)} of {num.format(props.leads.length)}
        </span>
      }
    >
      <div className="mb-3 grid grid-cols-1 gap-2 @lg:grid-cols-2 @4xl:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="relative @lg:col-span-2 @4xl:col-span-1">
          <Search
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--text-subtle)]"
          />
          <input
            ref={searchField}
            aria-label="Search pipeline"
            placeholder="Name, company, phone or owner"
            value={props.search}
            onChange={(event) => props.onSearch(event.target.value)}
            className={cn(controlClass, "w-full pl-9")}
          />
        </div>
        <select
          aria-label="Pipeline stage scope"
          value={props.scope}
          onChange={(event) => {
            const value = event.target.value;
            if (
              value === "all" ||
              value === "open" ||
              value === "won" ||
              value === "lost"
            )
              props.onScope(value);
          }}
          className={controlClass}
        >
          <option value="all">All stages</option>
          <option value="open">Open opportunities</option>
          <option value="won">Won only</option>
          <option value="lost">Lost only</option>
        </select>
        <select
          aria-label="Sort pipeline leads"
          value={props.sort}
          onChange={(event) => {
            const value = event.target.value;
            if (value === "recent" || value === "value" || value === "score")
              props.onSort(value);
          }}
          className={controlClass}
        >
          <option value="recent">Recently updated</option>
          <option value="value">Highest value</option>
          <option value="score">Highest score</option>
        </select>
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Filter pipeline by score"
          className="flex flex-wrap gap-1.5"
        >
          {scores.map((score) => (
            <FilterChip
              key={score.label}
              active={props.score === score.value}
              tone={score.tone}
              onClick={() => props.onScore(score.value)}
            >
              {score.value === "Hot" && <Flame size={12} aria-hidden="true" />}
              {score.label}
              <span className="tabular-nums">
                {num.format(
                  props.leads.filter(
                    (lead) =>
                      scopeIncludes(lead.pipeline_stage, props.scope) &&
                      (!score.value || lead.score_category === score.value),
                  ).length,
                )}
              </span>
            </FilterChip>
          ))}
        </div>
        {filtered && props.visible.length > 0 && (
          <button
            type="button"
            onClick={props.onClear}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--text-subtle)] hover:bg-[var(--bg-hover)]"
          >
            <X size={12} aria-hidden="true" />
            Clear filters
          </button>
        )}
      </div>
      {props.leads.length === 0 ? (
        <PanelEmpty
          icon={Layers}
          tone="indigo"
          title="No pipeline data yet"
          description="Add your first lead to begin tracking opportunities through each stage."
          actionLabel="Add lead"
          onAction={props.onNew}
        />
      ) : props.visible.length === 0 ? (
        <PanelEmpty
          icon={Search}
          tone="slate"
          title="No matching opportunities"
          description="Adjust your search or filters to see more leads."
          actionLabel="Clear filters"
          onAction={props.onClear}
        />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-soft)] pt-3">
            <label className="flex min-w-0 items-center gap-2 text-xs text-[var(--text-subtle)]">
              Jump to stage
              <select
                aria-label="Jump to stage"
                value={active}
                onChange={(event) => jumpTo(event.target.value)}
                className={cn(controlClass, "max-w-56")}
              >
                {stages.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage} ({grouped.get(stage)?.length ?? 0})
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                className="btn-compact"
                aria-label="Previous board stage"
                disabled={stages.indexOf(active) <= 0}
                onClick={() => jumpTo(stages[stages.indexOf(active) - 1])}
              >
                <ChevronLeft size={14} aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                className="btn-compact"
                aria-label="Next board stage"
                disabled={stages.indexOf(active) >= stages.length - 1}
                onClick={() => jumpTo(stages[stages.indexOf(active) + 1])}
              >
                <ChevronRight size={14} aria-hidden="true" />
              </Button>
            </div>
          </div>
          <p className="mb-3 text-xs text-[var(--text-subtle)]">
            Scroll across stages or use the stage picker. Back and Next move a
            lead one stage.
          </p>
          <div
            ref={rail}
            role="region"
            aria-label="Sales pipeline stages"
            tabIndex={0}
            className="flex min-w-0 gap-3 overflow-x-auto overscroll-x-contain rounded-lg pb-3"
          >
            {stages.map((stage) => {
              const leads = grouped.get(stage) ?? [];
              const value = leads.reduce(
                (sum, lead) => sum + (lead.estimated_monthly_value ?? 0),
                0,
              );
              const tone = stageTone(stage);
              return (
                <section
                  key={stage}
                  ref={(element) => {
                    if (element) columns.current.set(stage, element);
                    else columns.current.delete(stage);
                  }}
                  aria-label={`${stage} stage`}
                  tabIndex={-1}
                  className="flex w-full min-w-0 shrink-0 flex-col rounded-lg bg-[var(--bg-hover)] @lg:w-64"
                >
                  <header
                    className={cn(
                      "flex min-h-20 shrink-0 items-start justify-between gap-2 rounded-t-lg border-b px-3 py-3",
                      tone.tint,
                      tone.tintBorder,
                    )}
                  >
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
                        {stage}
                      </h3>
                      <p
                        className={cn(
                          "mt-1 text-xs font-medium tabular-nums",
                          tone.text,
                        )}
                      >
                        {formatInr(value)}
                      </p>
                    </div>
                    <Tag tone={tone}>{num.format(leads.length)}</Tag>
                  </header>
                  {leads.length > 0 ? (
                    <ul className="max-h-[36rem] flex-1 divide-y divide-[var(--border-soft)] overflow-y-auto px-2">
                      {leads.map((lead) => (
                        <PipelineOpportunity
                          key={lead.id}
                          lead={lead}
                          pending={props.pending.includes(lead.id)}
                          error={props.errors[lead.id]}
                          onNode={(node) => {
                            if (node) opportunities.current.set(lead.id, node);
                            else opportunities.current.delete(lead.id);
                          }}
                          onMove={(next) => {
                            movingFocus.current = lead.id;
                            props.onMove(lead, next);
                          }}
                        />
                      ))}
                    </ul>
                  ) : (
                    <p className="px-3 py-5 text-xs text-[var(--text-subtle)]">
                      {filtered
                        ? "No matching leads in this stage."
                        : "No leads in this stage yet."}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => props.onStageLeads(stage)}
                    className={cn(
                      "mt-auto flex min-h-9 items-center justify-between gap-2 border-t border-[var(--border-soft)] px-3 text-xs font-medium hover:bg-[var(--bg-hover)]",
                      tone.text,
                    )}
                  >
                    View stage in leads
                    <ChevronRight size={12} aria-hidden="true" />
                  </button>
                </section>
              );
            })}
          </div>
        </>
      )}
    </Panel>
  );
}

export function PipelineSkeleton() {
  return (
    <div className="@container space-y-6" aria-busy="true">
      <span className="sr-only" role="status">
        Loading sales pipeline
      </span>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] @5xl:grid-cols-5">
        {[0, 1, 2, 3, 4].map((index) => (
          <div
            key={index}
            className={cn(
              "h-[6.75rem] bg-[var(--bg-card)] p-4",
              index === 4 && "col-span-2 @5xl:col-span-1",
            )}
          >
            <div className="skeleton h-3 w-20" />
            <div className="skeleton mt-3 h-7 w-24" />
          </div>
        ))}
      </div>
      <Panel title="Pipeline board" style="pipeline">
        <div className="skeleton mb-4 h-9 w-full" />
        <div className="flex gap-3 overflow-hidden">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="w-full shrink-0 @lg:w-64">
              <div className="skeleton mb-3 h-20 w-full" />
              <div className="skeleton h-48 w-full" />
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
