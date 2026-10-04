"use client";

import FollowupsSection from "../../components/crm/FollowupsSection";
import type { CRMFollowUp } from "@/lib/api";

if (typeof window !== "undefined") {
  const original = window.fetch.bind(window);
  const mode = new URLSearchParams(window.location.search).get("mode") || "populated";
  const day = (offset: number) => { const date = new Date(); date.setDate(date.getDate() + offset); date.setHours(11, 0, 0, 0); return date.toISOString(); };
  let records: CRMFollowUp[] = mode === "empty" ? [] : [
    { id: 9001, tenant_id: 1, title: "Confirm proposal details", type: "Call", lead_id: 9101, lead_name: "Preview Logistics", lead_phone: "+910000000001", assigned_user_name: "Preview owner", due_date: day(-2), due_time: "11:00", priority: "urgent", status: "pending", notes: "Confirm shipment volume and preferred destinations.", created_at: day(-3) },
    { id: 9002, tenant_id: 1, title: "Review shipping requirements", type: "Meeting", lead_id: 9102, lead_name: "Sample Exports", due_date: day(0), due_time: "11:00", priority: "medium", status: "pending", notes: "A longer note checks wrapping on narrow screens while keeping all context readable for the next person working with this lead.", created_at: day(-1) },
    { id: 9003, tenant_id: 1, title: "Send the revised quote", type: "Email", due_date: day(1), due_time: "11:00", priority: "high", status: "rescheduled", created_at: day(-1) },
    { id: 9004, tenant_id: 1, title: "Verify onboarding documents", type: "WhatsApp", due_date: day(0), due_time: "11:00", priority: "low", status: "completed", completed_at: new Date().toISOString().replace(/Z$/, ""), created_at: day(-1) },
    { id: 9005, tenant_id: 1, title: "Cancelled consultation", type: "Quote Follow-up", due_date: day(0), due_time: "11:00", priority: "medium", status: "cancelled", created_at: day(-1) },
    { id: 9006, tenant_id: 1, title: "Historic completion", type: "General", due_date: day(-4), due_time: "11:00", priority: "medium", status: "completed", completed_at: day(-3), created_at: day(-5) },
  ];
  const leads = [{ id: 9101, full_name: "Preview Logistics", phone: "+910000000001", company_name: "Preview Co." }, { id: 9102, full_name: "Sample Exports", phone: "+910000000002" }];
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.origin);
    if (!window.location.pathname.includes("zz-followups-preview")) return original(input, init);
    const method = init?.method || (input instanceof Request ? input.method : "GET");
    const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
    if (url.pathname.startsWith("/api/crm/followups")) {
      if (mode === "loading" || (mode === "slow-write" && method !== "GET")) await new Promise(resolve => setTimeout(resolve, mode === "loading" ? 15_000 : 5_000));
      if (mode === "error" || (mode === "write-error" && method !== "GET")) return reply({ detail: "Preview request failed. Please retry." }, 503);
      if (method === "GET") return reply(records);
      const payload: Partial<CRMFollowUp> = typeof init?.body === "string" ? JSON.parse(init.body) : {};
      const id = Number(url.pathname.split("/").at(-1));
      if (method === "DELETE") { records = records.filter(item => item.id !== id); return reply({ success: true }); }
      if (method === "PATCH") { records = records.map(item => item.id === id ? { ...item, ...payload, completed_at: payload.status === "completed" ? new Date().toISOString() : item.completed_at } : item); return reply(records.find(item => item.id === id)); }
      if (method === "POST") { const lead = leads.find(item => item.id === payload.lead_id); const created: CRMFollowUp = { id: 9900 + records.length, tenant_id: 1, title: "", type: "Call", due_date: day(0), priority: "medium", status: "pending", created_at: day(0), ...payload, lead_name: lead?.full_name, lead_phone: lead?.phone }; records.push(created); return reply(created); }
    }
    if (url.pathname === "/api/crm/leads") return mode === "partial" ? reply({ detail: "Preview lookup failed." }, 503) : reply(leads);
    if (method !== "GET") return reply({ detail: "Non-preview writes blocked." }, 403);
    return original(input, init);
  };
}

export default FollowupsSection;
