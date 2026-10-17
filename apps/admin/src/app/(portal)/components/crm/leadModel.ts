import type { CRMLead } from "@/lib/api";
import {
  validateEmail,
  validatePhone,
  validateFullName,
  validatePositiveNumber,
} from "@/lib/validation";
import { STAGE_ORDER } from "./crmMetrics";

export const LEAD_STAGES = STAGE_ORDER;
export const LEAD_SOURCES = [
  "Website",
  "Rate Calculator",
  "Quote Request",
  "Referral",
  "WhatsApp",
  "Phone",
  "Email",
  "Social Media",
  "Campaign",
  "Manual Entry",
];
export type LeadSortKey =
  | "full_name"
  | "phone"
  | "source"
  | "lead_score"
  | "pipeline_stage"
  | "estimated_monthly_value";
export type LeadSort = { key: LeadSortKey; dir: "asc" | "desc" } | null;
export type ScoreFilter = "" | "Hot" | "Warm" | "Cold";
export type LeadColumnFilters = Record<
  "name" | "contact" | "source" | "score" | "stage" | "value",
  string
>;
export const EMPTY_COLUMN_FILTERS: LeadColumnFilters = {
  name: "",
  contact: "",
  source: "",
  score: "",
  stage: "",
  value: "",
};

export interface LeadFormValues {
  full_name: string;
  phone: string;
  email: string;
  company_name: string;
  source: string;
  customer_type: string;
  pipeline_stage: string;
  priority: string;
  expected_monthly_shipments: number;
  estimated_monthly_value: number;
  preferred_destination_countries: string;
  notes: string;
}

export function leadFormValues(lead?: CRMLead): LeadFormValues {
  return {
    full_name: lead?.full_name ?? "",
    phone: lead?.phone ?? "",
    email: lead?.email ?? "",
    company_name: lead?.company_name ?? "",
    source: lead?.source ?? "Website",
    customer_type: lead?.customer_type ?? "individual",
    pipeline_stage: lead?.pipeline_stage ?? "New",
    priority: lead?.priority ?? "medium",
    expected_monthly_shipments: lead?.expected_monthly_shipments ?? 5,
    estimated_monthly_value: lead?.estimated_monthly_value ?? 10000,
    preferred_destination_countries: lead
      ? (lead.preferred_destination_countries ?? "")
      : "USA, UK, UAE",
    notes: lead?.notes ?? "",
  };
}

export function validateLeadForm(
  values: LeadFormValues,
): Partial<Record<keyof LeadFormValues, string>> {
  const errors: Partial<Record<keyof LeadFormValues, string>> = {};
  const checks = {
    full_name: validateFullName(values.full_name, "Full Name"),
    phone: validatePhone(values.phone, true),
    email: validateEmail(values.email, false),
    expected_monthly_shipments: validatePositiveNumber(
      values.expected_monthly_shipments,
      "Estimated Monthly Shipments",
      0,
    ),
    estimated_monthly_value: validatePositiveNumber(
      values.estimated_monthly_value,
      "Estimated Monthly Value",
      0,
    ),
  };
  for (const key of Object.keys(checks) as (keyof typeof checks)[]) {
    if (!checks[key].valid)
      errors[key] = checks[key].message ?? "Please check this field.";
  }
  if (!Number.isInteger(values.expected_monthly_shipments))
    errors.expected_monthly_shipments = "Enter a whole number of shipments.";
  return errors;
}

export const leadErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

export function formatLeadTimestamp(value: string): string {
  const date = new Date(
    /(Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`,
  );
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
}
