'use client';

import { useRouter } from 'next/navigation';
import LeadsSection from '../../components/crm/LeadsSection';
import type { CRMLead, CRMActivity } from '@/lib/api';

const fixture: CRMLead[] = [
  { id: 900001, tenant_id: 1, full_name: 'Priya Shah', phone: '+919876500001', email: 'priya@example.test', company_name: 'Northstar Exports', source: 'Referral', pipeline_stage: 'Qualified', status: 'open', priority: 'high', lead_score: 85, score_category: 'Hot', expected_monthly_shipments: 30, estimated_monthly_value: 125000, preferred_destination_countries: 'USA, UK', created_at: '2026-10-01T10:00:00', updated_at: '2026-10-03T11:00:00' },
  { id: 900002, tenant_id: 1, full_name: 'Arjun Mehta', phone: '+919876500002', email: null, company_name: 'Meridian Studio', source: 'Website', pipeline_stage: 'New', status: 'open', priority: 'medium', lead_score: 45, score_category: 'Warm', expected_monthly_shipments: 12, estimated_monthly_value: 45000, created_at: '2026-10-02T10:00:00', updated_at: '2026-10-02T10:00:00' },
  { id: 900003, tenant_id: 1, full_name: 'Nisha Rao', phone: '+919876500003', email: 'nisha@example.test', source: 'WhatsApp', pipeline_stage: 'Contacted', status: 'open', priority: 'low', lead_score: 20, score_category: 'Cold', estimated_monthly_value: 12000, created_at: '2026-10-03T10:00:00', updated_at: '2026-10-03T10:00:00' },
  { id: 900004, tenant_id: 1, full_name: 'Dev Kumar', phone: '+919876500004', company_name: 'Atlas Trading', source: 'Phone', pipeline_stage: 'Won', status: 'converted', priority: 'high', lead_score: 65, score_category: 'Hot', estimated_monthly_value: 80000, created_at: '2026-09-02T10:00:00', updated_at: '2026-10-02T10:00:00' },
  { id: 900005, tenant_id: 1, full_name: 'Maya Iyer With A Longer Contact Name', phone: '+919876500005', company_name: 'A Very Long Company Name To Verify Table Truncation', source: 'Email', pipeline_stage: 'Lost', status: 'lost', priority: 'low', lead_score: 15, score_category: 'Cold', estimated_monthly_value: 0, created_at: '2026-09-03T10:00:00', updated_at: '2026-09-03T10:00:00' },
];
let leads = fixture.map(lead => ({ ...lead }));
let activities: CRMActivity[] = [{ id: 900010, tenant_id: 1, lead_id: 900001, user_name: 'Demo sales operator', activity_type: 'Call', notes: 'Discussed recurring shipping requirements. Send a quote for the USA lane.', channel: 'phone', direction: 'outbound', created_at: '2026-10-03T12:00:00' }];
let nextId = 900020;

if (typeof window !== 'undefined') {
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    if (!window.location.pathname.includes('/crm/zz-leads-preview')) return originalFetch(input, init);
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.origin);
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const mode = new URLSearchParams(window.location.search).get('state') ?? 'populated';
    const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (method !== 'GET' && !url.pathname.startsWith('/api/crm/')) return response({ detail: 'Mock verification blocks non-CRM writes.' }, 409);
    if (!url.pathname.startsWith('/api/crm/')) return originalFetch(input, init);
    if (mode === 'loading') return new Promise<Response>(() => {});
    if (method === 'GET' && url.pathname === '/api/crm/leads') {
      if (mode === 'error') return response({ detail: 'Mock leads request failed.' }, 503);
      return response(mode === 'empty' ? [] : leads);
    }
    if (method === 'GET' && url.pathname === '/api/crm/activities') return mode === 'partial' ? response({ detail: 'Mock activities are unavailable; lead details still work.' }, 503) : response(activities.filter(activity => activity.lead_id === Number(url.searchParams.get('lead_id'))));
    if (method !== 'GET') {
      if (mode === 'write-error') return response({ detail: 'Mock write rejected. No database was changed.' }, 422);
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
      const id = Number(url.pathname.split('/')[4]);
      const lead = leads.find(item => item.id === id);
      if (url.pathname === '/api/crm/activities') {
        const activity = { id: nextId++, tenant_id: 1, user_name: 'Demo sales operator', channel: 'internal', direction: 'outbound', created_at: new Date().toISOString(), ...body };
        activities = [activity, ...activities]; return response(activity, 201);
      }
      if (url.pathname === '/api/crm/leads' && method === 'POST') {
        const created = { id: nextId++, tenant_id: 1, status: 'open', lead_score: 45, score_category: 'Warm', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...body };
        leads = [created, ...leads]; return response(created, 201);
      }
      if (!lead) return response({ detail: 'Mock lead not found.' }, 404);
      if (method === 'DELETE') { leads = leads.filter(item => item.id !== id); return response({ success: true, message: 'Mock lead deleted.' }); }
      if (url.pathname.endsWith('/convert')) { Object.assign(lead, { status: 'converted', pipeline_stage: 'Won', converted_customer_id: 900099 }); return response({ success: true, customer_id: 900099, message: 'Mock lead converted.' }); }
      Object.assign(lead, body); return response(lead);
    }
    return response({ detail: 'Unimplemented mock request blocked.' }, 404);
  };
}

export default function Preview() {
  const router = useRouter();
  return <LeadsSection onOpenCreateQuote={lead => router.push(`/crm/quotes?action=new&leadId=${lead.id}`)} onOpenCreateFollowup={lead => router.push(`/crm/followups?action=new&leadId=${lead.id}`)} />;
}
