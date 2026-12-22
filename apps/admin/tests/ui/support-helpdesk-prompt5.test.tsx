import assert from 'node:assert/strict';
import React from 'react';
import { createRoot } from 'react-dom/client';
import SupportManagementPage from '../../src/app/(portal)/support/page';

const flush = () => new Promise((r) => setTimeout(r, 30));

function installMockFetch() {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  const sampleTicket = {
    id: 101,
    tenant_id: 1,
    ticket_number: 'TKT-0101',
    user_id: 15,
    customer_name: 'Rohan Mehta',
    customer_email: 'rohan@acme.in',
    customer_phone: '+91-9876543210',
    source: 'admin_helpdesk',
    subject: 'Delayed shipment AWB-9012',
    message: 'Shipment delayed at Mumbai gateway.',
    category: 'shipment',
    subcategory: 'Delay',
    priority: 'high',
    status: 'open',
    assigned_to_id: 7,
    assigned_to_name: 'Priya Support',
    assigned_to_code: 'EMP-102',
    assigned_department: 'Operations',
    preferred_contact_method: 'email',
    shipment_id: 9012,
    invoice_id: null,
    payment_id: null,
    sla_deadline: '2026-12-23T12:00:00',
    is_sla_breached: false,
    sla_risk: 'at_risk',
    is_escalated: false,
    escalation_level: 0,
    escalation_reason: null,
    reopened_count: 0,
    awaiting_staff_response: true,
    created_at: '2026-12-22T09:00:00',
    updated_at: '2026-12-22T09:30:00',
  };

  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const method = (init.method || 'GET').toUpperCase();
    const path = String(url);
    calls.push({ url: path, method, body: typeof init.body === 'string' ? init.body : undefined });
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

    if (path.includes('/api/support/admin/overview')) {
      return json({
        total_tickets: 12,
        new_tickets: 2,
        open_tickets: 4,
        in_progress_tickets: 2,
        pending_customer_responses: 1,
        awaiting_staff_responses: 5,
        resolved_tickets: 2,
        closed_tickets: 1,
        escalated_tickets: 1,
        overdue_tickets: 1,
        avg_resolution_hours: 4.5,
      });
    }
    if (path.includes('/api/support/admin/tickets/101/reply')) {
      const parsed = JSON.parse(String(init.body || '{}'));
      return json({
        ticket: sampleTicket,
        replies: [
          {
            id: 55,
            user_id: 1,
            author_name: 'Admin User',
            message: parsed.message,
            is_staff_reply: true,
            is_internal_note: Boolean(parsed.is_internal_note),
            created_at: '2026-12-22T10:00:00',
          },
        ],
        audit_history: [{ id: 1, action: 'support.reply_added', actor_email: 'admin@test.local', created_at: '2026-12-22T10:00:00' }],
      });
    }
    if (path.includes('/api/support/admin/tickets/101')) {
      return json({
        ticket: sampleTicket,
        replies: [],
        audit_history: [{ id: 1, action: 'support.ticket_created', actor_email: 'admin@test.local', created_at: '2026-12-22T09:00:00' }],
      });
    }
    if (path.includes('/api/support/admin/tickets') && method === 'POST') {
      return json({ ticket: sampleTicket, replies: [], audit_history: [] }, 201);
    }
    if (path.includes('/api/support/admin/tickets')) {
      return json({ items: [sampleTicket], total: 1, skip: 0, limit: 20 });
    }
    if (path.includes('/api/support/admin/sla-policies')) {
      return json([
        {
          id: 1,
          category: 'shipment',
          priority: 'high',
          first_response_hours: 2,
          resolution_hours: 12,
          default_department: 'Operations',
          is_active: true,
        },
      ]);
    }
    if (path.includes('/api/support/admin/analytics')) {
      return json({
        total_tickets: 12,
        by_category: { shipment: 6, payment: 4, general: 2 },
        by_priority: { high: 5, normal: 7 },
        by_status: { open: 4, resolved: 8 },
        employee_workload: [{ employee_name: 'Priya Support', open: 3, resolved: 5, total: 8 }],
        avg_first_response_hours: 1.2,
        avg_resolution_hours: 4.5,
        sla_compliance_pct: 91.7,
        reopened_pct: 8.3,
        issue_trends: [{ date: '2026-12-22', count: 4 }],
      });
    }
    if (path.includes('/api/support/admin/automation/sla-scan')) {
      return json({ scanned_open: 7, breached: 1, at_risk: 2, alerts_sent: 2 });
    }
    if (path.includes('/api/support/admin/agent/message')) {
      return json({
        intent: 'escalate_preview',
        reply: 'Prepared escalation preview for TKT-0101. Confirm to escalate.',
        requires_confirmation: true,
        confirmation_token: 'tok_support_esc_1234567890abcd',
        preview: { ticket_number: 'TKT-0101', target_level: 1, reason: 'SLA breach risk' },
        data: { items: [sampleTicket] },
        session_id: 'sess-1',
      });
    }
    if (path.includes('/api/support/admin/agent/confirm')) {
      return json({
        executed: true,
        operation: 'ticket_escalate',
        message: 'Ticket TKT-0101 escalated.',
        result: { ticket: sampleTicket, replies: [], audit_history: [] },
      });
    }
    if (path.includes('/api/admin/staff')) {
      return json({ items: [{ id: 7, employee_code: 'EMP-102', full_name: 'Priya Support', email: 'priya@uniex.in', role: 'operations' }], total: 1 });
    }
    return json({});
  };
  return calls;
}

test('SupportManagementPage renders KPIs, ticket drawer internal note, analytics/SLA policies, and Helpdesk Agent', async () => {
  const calls = installMockFetch();
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);

  root.render(React.createElement(SupportManagementPage));
  await flush();
  await flush();

  assert.ok(host.textContent?.includes('Support Helpdesk & SLA Console'), 'Missing helpdesk header');
  assert.ok(host.textContent?.includes('TKT-0101'), 'Missing ticket number in directory');
  assert.ok(host.textContent?.includes('Pending Customer'), 'Missing overview card label');

  // Open detail drawer & post internal staff note
  const row = host.querySelector('tbody tr') as HTMLElement;
  assert.ok(row, 'Missing ticket row');
  row.click();
  await flush();
  await flush();

  assert.ok(host.textContent?.includes('Conversation Thread & Internal Notes'), 'Missing drawer thread header');
  const noteTabBtn = Array.from(host.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Internal Note')
  ) as HTMLButtonElement;
  noteTabBtn.click();
  await flush();

  const textarea = host.querySelector('textarea') as HTMLTextAreaElement;
  const nativeSet = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!;
  nativeSet.call(textarea, 'Verified carrier scan internally — waiting hub confirmation.');
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  textarea.dispatchEvent(new Event('change', { bubbles: true }));
  await flush();

  const noteForm = textarea.closest('form') as HTMLFormElement;
  assert.ok(noteForm, 'Missing reply/note form');
  noteForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await flush();
  await flush();

  const noteCall = calls.find((c) => c.url.includes('/api/support/admin/tickets/101/reply'));
  assert.ok(noteCall?.body?.includes('"is_internal_note":true'), 'Internal note flag must be sent');
  assert.ok(host.textContent?.includes('Internal staff note saved') || host.textContent?.includes('Internal Note'), 'Note rendered');

  const closeBtn = host.querySelector('button[aria-label="Close ticket detail drawer"]') as HTMLButtonElement;
  closeBtn.click();
  await flush();

  // Switch to Analytics & SLA Policies tab
  const analyticsBtn = Array.from(host.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Analytics & SLA Policies')
  ) as HTMLButtonElement;
  analyticsBtn.click();
  await flush();
  await flush();
  assert.ok(host.textContent?.includes('Configurable SLA Policies'), 'Missing SLA policies table');
  assert.ok(host.textContent?.includes('91.7%'), 'Missing SLA compliance stat');

  // Switch to Support Helpdesk Agent tab and confirm action
  const agentBtn = Array.from(host.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Support Helpdesk Agent')
  ) as HTMLButtonElement;
  agentBtn.click();
  await flush();

  const quickBtn = Array.from(host.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Which tickets are close to breaching SLA?')
  ) as HTMLButtonElement;
  quickBtn.click();
  await flush();
  await flush();

  const confirmBtn = Array.from(host.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Confirm & Execute Action')
  ) as HTMLButtonElement;
  assert.ok(confirmBtn, 'Confirmation card button missing');
  confirmBtn.click();
  await flush();
  await flush();

  assert.ok(calls.some((c) => c.url.includes('/api/support/admin/agent/confirm')), 'Confirm endpoint not called');

  root.unmount();
  host.remove();
});
