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
export const BUSINESS_TYPES = ["exporter", "importer", "ecommerce", "manufacturer", "retail", "individual"];
export const LOGISTICS_SERVICES = ["Air Express", "Standard Express", "Economy Courier", "Sea Freight", "Air Cargo", "Documents"];
export const SHIPMENT_FREQUENCIES = ["Daily", "Weekly", "Monthly", "Regular", "Ad-hoc"];
export const LEAD_PRIORITIES = ["low", "medium", "high", "urgent"] as const;

export type LeadSortKey =
  | "id"
  | "full_name"
  | "phone"
  | "source"
  | "lead_score"
  | "pipeline_stage"
  | "priority"
  | "estimated_monthly_value"
  | "next_follow_up_at"
  | "created_at";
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
  address: string;
  city: string;
  source: string;
  customer_type: string;
  business_type: string;
  preferred_service: string;
  origin_country: string;
  destination_country: string;
  pipeline_stage: string;
  priority: string;
  expected_shipment_volume: number;
  expected_monthly_shipments: number;
  shipment_frequency: string;
  estimated_monthly_value: number;
  preferred_destination_countries: string;
  assigned_user_id: string;
  next_follow_up_at: string;
  notes: string;
}

export function leadFormValues(lead?: CRMLead): LeadFormValues {
  return {
    full_name: lead?.full_name ?? "",
    phone: lead?.phone ?? "",
    email: lead?.email ?? "",
    company_name: lead?.company_name ?? "",
    address: lead?.address ?? "",
    city: lead?.city ?? "",
    source: lead?.source ?? "Website",
    customer_type: lead?.customer_type ?? "individual",
    business_type: lead?.business_type ?? "exporter",
    preferred_service: lead?.preferred_service ?? "Standard Express",
    origin_country: lead?.origin_country ?? "India",
    destination_country: lead?.destination_country ?? "",
    pipeline_stage: lead?.pipeline_stage ?? "New",
    priority: lead?.priority ?? "medium",
    expected_shipment_volume: lead?.expected_shipment_volume ?? 10,
    expected_monthly_shipments: lead?.expected_monthly_shipments ?? 5,
    shipment_frequency: "Monthly",
    estimated_monthly_value: lead?.estimated_monthly_value ?? 10000,
    preferred_destination_countries: lead
      ? (lead.preferred_destination_countries ?? "")
      : "USA, UK, UAE",
    assigned_user_id: lead?.assigned_user_id ? String(lead.assigned_user_id) : "",
    next_follow_up_at: lead?.next_follow_up_at ? lead.next_follow_up_at.slice(0, 10) : "",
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
