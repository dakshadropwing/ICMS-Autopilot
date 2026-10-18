import type { crmApi } from "@/lib/api";
import { STAGE_ORDER } from "./crmMetrics";
import type { ScoreFilter } from "./leadModel";

export type PipelineResponse = Awaited<ReturnType<typeof crmApi.getPipeline>>;
export type PipelineLead = PipelineResponse[string]["leads"][number] & {
  pipeline_stage: string;
};
export type PipelineScope = "all" | "open" | "won" | "lost";
export type PipelineSort = "recent" | "value" | "score";

export function pipelineLeads(board: PipelineResponse): PipelineLead[] {
  const nullableString = (value: unknown) =>
    value == null || typeof value === "string";
  return STAGE_ORDER.flatMap((stage) => {
    const column = board[stage];
    if (!column) return [];
    if (!Array.isArray(column.leads))
      throw new Error(
        "The pipeline response is incomplete. Refresh to try again.",
      );
    return column.leads.map((lead) => {
      if (
        !lead ||
        !Number.isInteger(lead.id) ||
        typeof lead.full_name !== "string" ||
        typeof lead.phone !== "string" ||
        !Number.isFinite(lead.lead_score) ||
        typeof lead.score_category !== "string" ||
        typeof lead.priority !== "string" ||
        !nullableString(lead.company_name) ||
        !nullableString(lead.assigned_user_name) ||
        !nullableString(lead.updated_at) ||
        (lead.estimated_monthly_value != null &&
          !Number.isFinite(lead.estimated_monthly_value))
      )
        throw new Error(
          "The pipeline contains an invalid lead. Refresh to try again.",
        );
      return { ...lead, pipeline_stage: stage };
    });
  });
}

export function scopeIncludes(stage: string, scope: PipelineScope): boolean {
  return (
    scope === "all" ||
    (scope === "open"
      ? stage !== "Won" && stage !== "Lost"
      : stage === (scope === "won" ? "Won" : "Lost"))
  );
}

export function filterPipeline(
  leads: PipelineLead[],
  search: string,
  score: ScoreFilter,
  scope: PipelineScope,
  sort: PipelineSort,
): PipelineLead[] {
  const query = search.trim().toLowerCase();
  const timestamp = (value: string | null) => {
    if (!value) return 0;
    const parsed = new Date(
      /(Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`,
    ).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  };
  return leads
    .filter(
      (lead) =>
        scopeIncludes(lead.pipeline_stage, scope) &&
        (!score || lead.score_category === score) &&
        (!query ||
          [
            lead.full_name,
            lead.company_name,
            lead.phone,
            lead.assigned_user_name,
          ].some((value) => value?.toLowerCase().includes(query))),
    )
    .sort((a, b) =>
      sort === "value"
        ? (b.estimated_monthly_value ?? 0) - (a.estimated_monthly_value ?? 0)
        : sort === "score"
          ? b.lead_score - a.lead_score
          : timestamp(b.updated_at) - timestamp(a.updated_at),
    );
}

export function pipelineTotals(leads: PipelineLead[]) {
  const open = leads.filter((lead) =>
    scopeIncludes(lead.pipeline_stage, "open"),
  );
  return {
    total: leads.length,
    open: open.length,
    won: leads.filter((lead) => lead.pipeline_stage === "Won").length,
    lost: leads.filter((lead) => lead.pipeline_stage === "Lost").length,
    openValue: open.reduce(
      (sum, lead) => sum + (lead.estimated_monthly_value ?? 0),
      0,
    ),
  };
}
