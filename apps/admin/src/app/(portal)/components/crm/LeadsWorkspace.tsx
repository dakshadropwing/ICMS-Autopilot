"use client";

import { useMemo, useState } from "react";
import {
  Users,
  Target,
  Flame,
  BadgeCheck,
  IndianRupee,
  Search,
  SlidersHorizontal,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Pencil,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { Button, cn } from "@uniex/shared-ui";
import type { CRMLead, CrmStaffMember } from "@/lib/api";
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
import { isConverted } from "./crmMetrics";
import {
  EMPTY_COLUMN_FILTERS,
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STAGES,
  type LeadColumnFilters,
  type LeadSort,
  type LeadSortKey,
  type ScoreFilter,
} from "./leadModel";

export const leadControlClass =
  "min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:opacity-60";

export function LeadsSummary({
  leads,
  onFilter,
}: {
  leads: CRMLead[];
  onFilter: (
    filter: "all" | "hot" | "qualified" | "converted" | "open",
  ) => void;
}) {
  const open = leads.filter(
    (lead) => !isConverted(lead) && lead.pipeline_stage !== "Lost",
  );
  const kpis = [
    {
      key: "all" as const,
      label: "Total leads",
      value: num.format(leads.length),
      note: `${num.format(leads.filter((l) => l.pipeline_stage === "New").length)} new`,
      icon: Users,
      tone: "sky" as Tone,
    },
    {
      key: "hot" as const,
      label: "Hot leads",
      value: num.format(leads.filter((l) => l.score_category === "Hot").length),
      note: "Highest lead scores",
      icon: Flame,
      tone: "red" as Tone,
    },
    {
      key: "qualified" as const,
      label: "Qualified",
      value: num.format(
        leads.filter((l) => l.pipeline_stage === "Qualified").length,
      ),
      note: "Qualified stage",
      icon: Target,
      tone: "violet" as Tone,
    },
    {
      key: "converted" as const,
      label: "Won / converted",
      value: num.format(leads.filter(isConverted).length),
      note: "Closed successfully",
      icon: BadgeCheck,
      tone: "brand" as Tone,
    },
    {
      key: "open" as const,
      label: "Open pipeline value",
      value: formatInr(
        open.reduce(
          (sum, lead) => sum + (lead.estimated_monthly_value ?? 0),
          0,
        ),
      ),
      note: `${num.format(open.length)} open opportunities`,
      icon: IndianRupee,
      tone: "brand" as Tone,
    },
  ];
  return (
    <div className="crm-smooth @container">
      <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] @5xl:grid-cols-5">
        {kpis.map((kpi, index) => (
          <li
            key={kpi.key}
            className={cn(
              "min-w-0",
              index === 4 && "col-span-2 @5xl:col-span-1",
            )}
          >
            <button
              type="button"
              onClick={() => onFilter(kpi.key)}
              aria-label={`Filter ${kpi.label.toLowerCase()}`}
              className={cn(
                "flex h-full w-full cursor-pointer flex-col px-4 py-4 text-left focus-visible:relative focus-visible:z-10",
                index === 4
                  ? "bg-gradient-to-br from-[#1d5a28] to-[#2a7c39] text-white hover:brightness-110"
                  : cn(
                      TONES[kpi.tone].tint,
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
                  {kpi.label}
                </span>
                {index === 4 ? (
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20">
                    <IndianRupee size={16} aria-hidden="true" />
                  </span>
                ) : (
                  <IconChip icon={kpi.icon} tone={kpi.tone} />
                )}
              </span>
              <span
                className={cn(
                  "mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums",
                  index !== 4 && "text-[var(--text-primary)]",
                )}
              >
                {kpi.value}
              </span>
              <span
                className={cn(
                  "mt-2 text-xs font-medium tabular-nums",
                  index === 4 ? "text-white/80" : TONES[kpi.tone].text,
                )}
              >
                {kpi.note}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface LeadsWorkspaceProps {
  leads: CRMLead[];
  visible: CRMLead[];
  staff: CrmStaffMember[];
  search: string;
  stage: string;
  source: string;
  priority: string;
  assignedId: string;
  score: ScoreFilter;
  status: "" | "open" | "converted";
  columns: LeadColumnFilters;
  sort: LeadSort;
  savingStages: number[];
  onSearch: (value: string) => void;
  onStage: (value: string) => void;
  onSource: (value: string) => void;
  onPriority: (value: string) => void;
  onAssignedId: (value: string) => void;
  onScore: (value: ScoreFilter) => void;
  onStatus: (value: "" | "open" | "converted") => void;
  onColumns: (value: LeadColumnFilters) => void;
  onSort: (key: LeadSortKey) => void;
  onSetSort: (sort: LeadSort) => void;
  onClear: () => void;
  onOpen: (lead: CRMLead) => void;
  onEdit: (lead: CRMLead) => void;
  onDelete: (lead: CRMLead) => void;
  onNew: () => void;
  onChangeStage: (lead: CRMLead, stage: string) => void;
  onAssignLead: (lead: CRMLead, assignedUserId: number | null) => void;
}

const HEADERS: {
  label: string;
  key: LeadSortKey;
  column: keyof LeadColumnFilters;
  className?: string;
}[] = [
  { label: "ID", key: "id", column: "name", className: "hidden @xl:table-cell" },
  { label: "Lead & company", key: "full_name", column: "name" },
  {
    label: "Contact",
    key: "phone",
    column: "contact",
    className: "hidden @3xl:table-cell",
  },
  {
    label: "Service & lane",
    key: "source",
    column: "source",
    className: "hidden @4xl:table-cell",
  },
  {
    label: "Score & priority",
    key: "lead_score",
    column: "score",
    className: "hidden @2xl:table-cell",
  },
  { label: "Stage", key: "pipeline_stage", column: "stage" },
  {
    label: "Vol / Value",
    key: "estimated_monthly_value",
    column: "value",
    className: "hidden @xl:table-cell",
  },
  {
    label: "Follow-up / Created",
    key: "next_follow_up_at",
    column: "stage",
    className: "hidden @4xl:table-cell",
  },
];

export function LeadsWorkspace(props: LeadsWorkspaceProps) {
  const [showColumns, setShowColumns] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(props.visible.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedVisible = useMemo(
    () => props.visible.slice((safePage - 1) * pageSize, safePage * pageSize),
    [props.visible, safePage],
  );
  const scores = useMemo(
    () => ({
      "": props.leads.length,
      Hot: props.leads.filter((l) => l.score_category === "Hot").length,
      Warm: props.leads.filter((l) => l.score_category === "Warm").length,
      Cold: props.leads.filter((l) => l.score_category === "Cold").length,
    }),
    [props.leads],
  );
  const active = [
    {
      label: props.search ? `Search: ${props.search}` : "",
      clear: () => props.onSearch(""),
    },
    {
      label: props.stage ? `Stage: ${props.stage}` : "",
      clear: () => props.onStage(""),
    },
    {
      label: props.source ? `Source: ${props.source}` : "",
      clear: () => props.onSource(""),
    },
    {
      label: props.priority ? `Priority: ${props.priority}` : "",
      clear: () => props.onPriority(""),
    },
    {
      label: props.assignedId ? `Owner: #${props.assignedId}` : "",
      clear: () => props.onAssignedId(""),
    },
    {
      label: props.score ? `Score: ${props.score}` : "",
      clear: () => props.onScore(""),
    },
    {
      label: props.status
        ? props.status === "open"
          ? "Open opportunities"
          : "Won / converted"
        : "",
      clear: () => props.onStatus(""),
    },
    ...HEADERS.map((header) => ({
      label: props.columns[header.column]
        ? `${header.label}: ${props.columns[header.column]}`
        : "",
      clear: () => props.onColumns({ ...props.columns, [header.column]: "" }),
    })),
  ].filter((item) => item.label);
  const sources = [
    ...new Set([
      ...LEAD_SOURCES,
      ...props.leads.map((l) => l.source),
      ...(props.source ? [props.source] : []),
    ]),
  ];
  return (
    <Panel
      title="Lead directory"
      style="leads"
      action={
        <span
          role="status"
          className="shrink-0 text-xs tabular-nums text-[var(--text-subtle)]"
        >
          {num.format(props.visible.length)} of {num.format(props.leads.length)}
        </span>
      }
    >
      <div className="mb-3 grid grid-cols-1 gap-2 @lg:grid-cols-2 @4xl:grid-cols-[minmax(12rem,1fr)_auto_auto_auto_auto_auto]">
        <div className="relative min-w-0">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-2.5 text-[var(--text-subtle)]"
            aria-hidden="true"
          />
          <input
            aria-label="Search leads"
            placeholder="Name, company, phone, email or lane"
            value={props.search}
            onChange={(e) => {
              setPage(1);
              props.onSearch(e.target.value);
            }}
            className={cn(leadControlClass, "w-full pl-9")}
          />
        </div>
        <select
          aria-label="Filter by stage"
          value={props.stage}
          onChange={(e) => {
            setPage(1);
            props.onStage(e.target.value);
          }}
          className={leadControlClass}
        >
          <option value="">All stages</option>
          {LEAD_STAGES.map((stage) => (
            <option key={stage} value={stage}>
              {stage} (
              {props.leads.filter((l) => l.pipeline_stage === stage).length})
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by source"
          value={props.source}
          onChange={(e) => {
            setPage(1);
            props.onSource(e.target.value);
          }}
          className={leadControlClass}
        >
          <option value="">All sources</option>
          {sources.map((source) => (
            <option key={source} value={source}>
              {source} ({props.leads.filter((l) => l.source === source).length})
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by priority"
          value={props.priority}
          onChange={(e) => {
            setPage(1);
            props.onPriority(e.target.value);
          }}
          className={leadControlClass}
        >
          <option value="">All priorities</option>
          {LEAD_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p[0].toUpperCase() + p.slice(1)}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by employee"
          value={props.assignedId}
          onChange={(e) => {
            setPage(1);
            props.onAssignedId(e.target.value);
          }}
          className={leadControlClass}
        >
          <option value="">All owners</option>
          {props.staff.map((m) => (
            <option key={m.id} value={String(m.id)}>
              {m.full_name}
            </option>
          ))}
        </select>
        <Button
          variant="outline"
          className="btn-compact"
          aria-expanded={showColumns}
          aria-controls="lead-column-filters"
          onClick={() => setShowColumns((value) => !value)}
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          Column filters
        </Button>
      </div>
      <div
        className="mb-3 flex flex-wrap gap-1.5"
        role="group"
        aria-label="Filter leads by score"
      >
        {(["", "Hot", "Warm", "Cold"] as const).map((score) => (
          <FilterChip
            key={score}
            active={props.score === score}
            tone={
              score === "Hot"
                ? "red"
                : score === "Warm"
                  ? "amber"
                  : score === "Cold"
                    ? "sky"
                    : "brand"
            }
            onClick={() => props.onScore(score)}
          >
            {score || "All"}
            <span className="tabular-nums opacity-80">
              {num.format(scores[score])}
            </span>
          </FilterChip>
        ))}
      </div>
      {showColumns && (
        <div
          id="lead-column-filters"
          className="mb-3 grid grid-cols-1 gap-2 rounded-lg bg-[var(--bg-hover)] p-3 @lg:grid-cols-2 @4xl:grid-cols-3"
        >
          {HEADERS.map((header) => (
            <label
              key={header.column}
              className="min-w-0 text-xs text-[var(--text-subtle)]"
            >
              {header.label}
              <input
                className={cn(leadControlClass, "mt-1 w-full")}
                value={props.columns[header.column]}
                onChange={(e) =>
                  props.onColumns({
                    ...props.columns,
                    [header.column]: e.target.value,
                  })
                }
                placeholder={`Filter ${header.label.toLowerCase()}`}
              />
            </label>
          ))}
          <Button
            variant="ghost"
            className="btn-compact"
            onClick={() => props.onColumns(EMPTY_COLUMN_FILTERS)}
          >
            Reset columns
          </Button>
        </div>
      )}
      {active.length > 0 && (
        <div
          className="mb-3 flex flex-wrap items-center gap-2"
          aria-label="Active lead filters"
        >
          {active.map((item) => (
            <button
              type="button"
              key={item.label}
              onClick={item.clear}
              className="inline-flex max-w-full items-center gap-1 rounded-md bg-[var(--bg-hover)] px-2 py-1 text-xs text-[var(--text-secondary)] ring-1 ring-inset ring-[var(--border-default)]"
              aria-label={`Remove ${item.label} filter`}
            >
              <span className="truncate">{item.label}</span>
              <X size={12} aria-hidden="true" />
            </button>
          ))}
          <button
            type="button"
            onClick={props.onClear}
            className="rounded-md text-xs font-medium text-[var(--brand-hover)] hover:underline dark:text-emerald-300"
          >
            Clear all
          </button>
        </div>
      )}
      {props.leads.length === 0 ? (
        <PanelEmpty
          icon={UserPlus}
          tone="sky"
          title="No leads yet"
          description="Add your first lead to begin tracking sales opportunities."
          actionLabel="Add lead"
          onAction={props.onNew}
        />
      ) : props.visible.length === 0 ? (
        <PanelEmpty
          icon={Search}
          tone="slate"
          title="No matching leads"
          description="Adjust your filters to see more opportunities."
          actionLabel="Clear filters"
          onAction={props.onClear}
        />
      ) : (
        <>
          <label className="mb-3 flex items-center gap-2 text-xs text-[var(--text-subtle)] @4xl:hidden">
            Sort leads
            <select
              aria-label="Sort leads"
              className={cn(leadControlClass, "flex-1")}
              value={props.sort?.key ?? ""}
              onChange={(e) => {
                const header = HEADERS.find(
                  (item) => item.key === e.target.value,
                );
                props.onSetSort(
                  header ? { key: header.key, dir: "asc" } : null,
                );
              }}
            >
              <option value="">Original order</option>
              {HEADERS.map((header) => (
                <option key={header.key} value={header.key}>
                  {header.label}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              className="btn-compact"
              disabled={!props.sort}
              aria-label="Reverse sort order"
              onClick={() => {
                if (props.sort)
                  props.onSetSort({
                    ...props.sort,
                    dir: props.sort.dir === "asc" ? "desc" : "asc",
                  });
              }}
            >
              {props.sort?.dir === "asc" ? (
                <ArrowUp size={14} />
              ) : (
                <ArrowDown size={14} />
              )}
            </Button>
          </label>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-left text-[13px]">
              <caption className="sr-only">
                Sales leads; select a lead to view its details and activities.
              </caption>
              <thead className="sticky top-0 bg-[var(--bg-card)] z-10">
                <tr className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]">
                  {HEADERS.map((header) => (
                    <th
                      key={header.key}
                      scope="col"
                      aria-sort={
                        props.sort?.key === header.key
                          ? props.sort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className={cn(
                        "px-2 py-2 font-medium",
                        header.className,
                        header.key === "estimated_monthly_value" &&
                          "text-right",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => props.onSort(header.key)}
                        className="inline-flex items-center gap-1 rounded-md text-left"
                      >
                        {header.label}
                        {props.sort?.key === header.key ? (
                          props.sort.dir === "asc" ? (
                            <ArrowUp size={12} aria-hidden="true" />
                          ) : (
                            <ArrowDown size={12} aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown size={12} aria-hidden="true" />
                        )}
                      </button>
                    </th>
                  ))}
                  <th scope="col" className="px-2 py-2 text-right font-medium min-w-[130px] whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {pagedVisible.map((lead) => (
                  <tr key={lead.id} className="hover:bg-[var(--bg-hover)]">
                    <td className="hidden whitespace-nowrap px-2 py-2.5 text-xs font-mono text-[var(--text-subtle)] @xl:table-cell">
                      #{lead.id}
                    </td>
                    <td className="max-w-[12rem] px-2 py-2.5">
                      <button
                        type="button"
                        onClick={() => props.onOpen(lead)}
                        className="flex max-w-full items-center gap-2.5 rounded-md text-left"
                      >
                        <span className="hidden @lg:block">
                          <Avatar name={lead.full_name} />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-[var(--text-primary)]">
                            {lead.company_name || lead.full_name}
                          </span>
                          <span className="block truncate text-xs text-[var(--text-subtle)]">
                            {lead.company_name ? lead.full_name : "Individual client"}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="hidden px-2 py-2.5 @3xl:table-cell">
                      <span className="block whitespace-nowrap tabular-nums text-[var(--text-secondary)]">
                        {lead.phone}
                      </span>
                      <span className="block max-w-[11rem] truncate text-xs text-[var(--text-subtle)]">
                        {lead.email || "—"}
                      </span>
                    </td>
                    <td className="hidden px-2 py-2.5 @4xl:table-cell">
                      <div className="space-y-1">
                        <Tag tone={TONES.slate}>{lead.preferred_service || lead.source || "—"}</Tag>
                        <div className="text-[11px] text-[var(--text-subtle)] truncate max-w-[11rem]">
                          {(lead.city || lead.origin_country || "India")} → {(lead.destination_country || lead.preferred_destination_countries || "TBD")}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">{lead.source}</div>
                      </div>
                    </td>
                    <td className="hidden px-2 py-2.5 @2xl:table-cell">
                      <div className="flex flex-col gap-1 items-start">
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
                          <span className="tabular-nums">{lead.lead_score}</span>{" "}
                          · {lead.score_category}
                        </Tag>
                        <span className="text-[10px] uppercase font-bold tracking-wide text-[var(--text-muted)]">
                          {(lead.priority || "medium")} · {lead.assigned_user_name || "Unassigned"}
                        </span>
                      </div>
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="space-y-1">
                        <select
                          aria-label={`Stage for ${lead.full_name}`}
                          value={lead.pipeline_stage}
                          disabled={props.savingStages.includes(lead.id)}
                          onChange={(e) =>
                            props.onChangeStage(lead, e.target.value)
                          }
                          className={cn(
                            "w-full min-w-0 max-w-[11rem] cursor-pointer rounded-md border border-transparent px-1.5 py-1 text-xs font-medium disabled:cursor-wait disabled:opacity-60",
                            stageTone(lead.pipeline_stage).badge,
                          )}
                        >
                          {LEAD_STAGES.map((stage) => (
                            <option
                              key={stage}
                              value={stage}
                              className="bg-[var(--bg-card)] text-[var(--text-primary)]"
                            >
                              {stage}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={`Owner for ${lead.full_name}`}
                          value={lead.assigned_user_id ? String(lead.assigned_user_id) : ""}
                          onChange={(e) =>
                            props.onAssignLead(lead, e.target.value ? Number(e.target.value) : null)
                          }
                          className="w-full min-w-0 max-w-[11rem] rounded-md border border-[var(--border-soft)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
                        >
                          <option value="">Unassigned</option>
                          {props.staff.map((m) => (
                            <option key={m.id} value={String(m.id)}>
                              {m.full_name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="hidden whitespace-nowrap px-2 py-2.5 text-right font-mono font-medium tabular-nums text-[var(--text-primary)] @xl:table-cell">
                      <div>{formatInr(lead.estimated_monthly_value)}</div>
                      <div className="text-[11px] font-sans text-[var(--text-subtle)]">
                        {num.format(lead.expected_monthly_shipments ?? 0)}/mo
                      </div>
                    </td>
                    <td className="hidden whitespace-nowrap px-2 py-2.5 text-xs text-[var(--text-subtle)] @4xl:table-cell">
                      <div>{lead.next_follow_up_at ? lead.next_follow_up_at.slice(0, 10) : "—"}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {lead.created_at ? lead.created_at.slice(0, 10) : "—"}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 whitespace-nowrap min-w-[130px]">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          className="hidden rounded-md px-2 py-1 text-xs font-medium text-[var(--brand-hover)] hover:bg-[var(--bg-hover)] dark:text-emerald-300 @3xl:block"
                          onClick={() => props.onOpen(lead)}
                        >
                          View 360
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${lead.full_name}`}
                          className="rounded-md p-1.5 text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                          onClick={() => props.onEdit(lead)}
                        >
                          <Pencil size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${lead.full_name}`}
                          className="rounded-md p-1.5 text-red-600 hover:bg-red-50 dark:bg-red-500/15 dark:text-red-400 dark:hover:bg-red-500/10"
                          onClick={() => props.onDelete(lead)}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-soft)] pt-3 text-xs tabular-nums text-[var(--text-subtle)]">
            <p>
              Showing {num.format((safePage - 1) * pageSize + 1)}–
              {num.format(Math.min(safePage * pageSize, props.visible.length))} of{" "}
              {num.format(props.visible.length)} matching leads (Page {safePage} / {totalPages}) · Select a name for Lead 360
            </p>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  className="btn-compact"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  className="btn-compact"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}

export function LeadsSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <span className="sr-only" role="status">
        Loading leads
      </span>
      <div className="@container">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] @5xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <div
              key={i}
              className={cn(
                "h-[8rem] bg-[var(--bg-card)] p-4",
                i === 4 && "col-span-2 @5xl:col-span-1",
              )}
            >
              <div className="skeleton h-3 w-20" />
              <div className="skeleton mt-3 h-7 w-24" />
              <div className="skeleton mt-3 h-3 w-16" />
            </div>
          ))}
        </div>
      </div>
      <Panel title="Lead directory" style="leads">
        <div className="skeleton mb-3 h-9 w-full" />
        <div className="skeleton mb-4 h-6 w-48" />
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="skeleton mb-3 h-10 w-full" />
        ))}
      </Panel>
    </div>
  );
}
