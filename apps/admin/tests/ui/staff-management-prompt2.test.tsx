import assert from 'node:assert/strict';
import React from 'react';
import { createRoot } from 'react-dom/client';
import StaffSection from '../../src/app/(portal)/components/StaffSection';

const flush = () => new Promise((r) => setTimeout(r, 30));

function installMockFetch() {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const method = (init.method || 'GET').toUpperCase();
    calls.push({ url: String(url), method, body: typeof init.body === 'string' ? init.body : undefined });
    const path = String(url);

    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

    if (path.includes('/api/admin/staff/overview')) {
      return json({
        total_staff: 4,
        active_staff: 2,
        inactive_staff: 1,
        pending_onboarding: 1,
        suspended_staff: 0,
        archived_staff: 0,
        recently_added: 1,
        requiring_profile_updates: 1,
        by_role: { operations: 2, admin: 1 },
        by_department: { Operations: 2 },
      });
    }
    if (path.endsWith('/api/admin/staff') || path.includes('/api/admin/staff?')) {
      return json({
        total: 1,
        skip: 0,
        limit: 25,
        items: [
          {
            id: 11,
            tenant_id: 1,
            employee_code: 'EMP-0011',
            full_name: 'Rahul Sharma',
            email: 'rahul@uniex.in',
            phone: '+919876543210',
            address: 'Panaji, Goa',
            role: 'operations',
            department: 'Operations',
            designation: 'Ops Lead',
            employment_type: 'full_time',
            employment_status: 'active',
            is_active: true,
            is_on_duty: false,
            is_verified: true,
            hub_id: 3,
            hub_name: 'Goa Hub',
            hub_code: 'GOA-01',
            reporting_manager_id: null,
            reporting_manager_name: null,
            joining_date: '2026-01-15T00:00:00',
            profile_image_url: null,
            identification_ref: null,
            emergency_contact_name: null,
            emergency_contact_phone: null,
            vehicle_type: null,
            vehicle_number: null,
            licence_number: null,
            archived_at: null,
            suspended_reason: null,
            last_active_at: null,
            created_at: '2026-01-15T00:00:00',
            updated_at: null,
            open_pickups_count: 0,
            profile_missing_fields: ['identification_ref'],
            requires_profile_update: true,
          },
        ],
      });
    }
    if (path.includes('/api/admin/staff/11/profile')) {
      return json({
        staff: {
          id: 11,
          tenant_id: 1,
          employee_code: 'EMP-0011',
          full_name: 'Rahul Sharma',
          email: 'rahul@uniex.in',
          phone: '+919876543210',
          address: 'Panaji, Goa',
          role: 'operations',
          department: 'Operations',
          designation: 'Ops Lead',
          employment_type: 'full_time',
          employment_status: 'active',
          is_active: true,
          is_on_duty: false,
          is_verified: true,
          hub_id: 3,
          hub_name: 'Goa Hub',
          hub_code: 'GOA-01',
          reporting_manager_id: null,
          reporting_manager_name: null,
          joining_date: '2026-01-15T00:00:00',
          profile_image_url: null,
          identification_ref: null,
          emergency_contact_name: null,
          emergency_contact_phone: null,
          vehicle_type: null,
          vehicle_number: null,
          licence_number: null,
          archived_at: null,
          suspended_reason: null,
          last_active_at: null,
          created_at: '2026-01-15T00:00:00',
          updated_at: null,
          open_pickups_count: 0,
          profile_missing_fields: ['identification_ref'],
          requires_profile_update: true,
        },
        permissions: ['shipments.view', 'tracking.view'],
        assigned_hub: { id: 3, name: 'Goa Hub', code: 'GOA-01', city: 'Panaji', state: 'Goa' },
        reporting_manager: null,
        direct_reports_count: 0,
        operational_assignments: { open_pickups_count: 0, total_shipments_assigned: 2, open_tickets_assigned: 1 },
        kyc_summary: { total_docs: 0, approved: 0, pending: 0, rejected: 0, latest_status: 'not_submitted', docs: [] },
        linked_records_summary: { shipments: 2, incentives: 0, audit_logs: 1, wallet_transactions: 0, support_tickets: 1, kyc_documents: 0 },
        can_hard_delete: false,
        activity_history: [{ id: 1, action: 'staff.create', actor_email: 'admin@uniex.in', actor_role: 'admin', reason: null, old_value: null, new_value: '{}', created_at: '2026-01-15T00:00:00' }],
      });
    }
    if (path.includes('/api/rbac/roles')) {
      return json([{ id: 1, name: 'operations', description: 'Ops', is_system: true, tenant_id: null, permissions: ['shipments.view'] }]);
    }
    if (path.includes('/api/rbac/permissions')) {
      return json([{ code: 'shipments.view', description: 'View shipments', category: 'Operations' }]);
    }
    if (path.includes('/api/admin/staff/agent/message')) {
      return json({
        intent: 'create_staff_preview',
        reply: 'Prepared preview for Rahul Sharma',
        requires_confirmation: true,
        confirmation_token: 'tok_1234567890abcdef123456',
        preview: { operation: 'staff_create', title: 'Confirm Staff Creation & Onboarding', payload: { full_name: 'Rahul Sharma', email: 'rahul@uniex.in', role: 'operations' }, hub_name: 'Goa Hub' },
        data: {},
        session_id: 's1',
      });
    }
    if (path.includes('/api/admin/staff/agent/confirm')) {
      return json({ executed: true, operation: 'staff_create', message: 'Created staff member Rahul Sharma (EMP-0011).', result: {} });
    }
    return json({});
  };
  return calls;
}

test('StaffSection renders live KPIs, directory, profile drawer lifecycle, RBAC, and Staff Agent', async () => {
  const calls = installMockFetch();
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(StaffSection));
  await flush();
  await flush();

  assert.match(host.textContent || '', /Pending Onboarding/);
  assert.match(host.textContent || '', /Profile Updates Needed/);
  assert.match(host.textContent || '', /EMP-0011/);
  assert.match(host.textContent || '', /Rahul Sharma/);

  // Open Profile Drawer
  const profBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Profile');
  assert.ok(profBtn);
  profBtn.click();
  await flush();
  await flush();
  assert.match(document.body.textContent || '', /Effective Permissions \(2\)/);
  assert.match(document.body.textContent || '', /Permanent delete blocked/);

  // Close drawer, switch to Roles & Permissions tab
  const closeBtn = Array.from(document.body.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === 'Close staff profile');
  closeBtn?.click();
  await flush();

  const rbacTab = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Roles & Permissions'));
  assert.ok(rbacTab);
  rbacTab.click();
  await flush();
  await flush();
  assert.match(host.textContent || '', /System Role/);

  // Switch to Staff Management Agent tab and trigger preview + confirm
  const agentTab = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Staff Management Agent'));
  assert.ok(agentTab);
  agentTab.click();
  await flush();
  const pill = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Rahul Sharma'));
  assert.ok(pill);
  pill.click();
  await flush();
  await flush();
  assert.match(host.textContent || '', /Confirm Staff Creation/);

  const confirmBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Confirm & Execute'));
  assert.ok(confirmBtn);
  confirmBtn.click();
  await flush();
  await flush();
  assert.ok(calls.some((c) => c.url.includes('/api/admin/staff/agent/confirm') && c.method === 'POST'));
  root.unmount();
  host.remove();
});
