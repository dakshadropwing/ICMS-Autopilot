import assert from 'node:assert/strict';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { KycDossiersWorkspace, KycVerificationAgentPanel } from '../../src/app/(portal)/components/KycDossierPanels';

const flush = () => new Promise((r) => setTimeout(r, 30));

function installMockFetch() {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const method = (init.method || 'GET').toUpperCase();
    calls.push({ url: String(url), method, body: typeof init.body === 'string' ? init.body : undefined });
    const path = String(url);
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

    if (path.includes('/api/kyc/admin/overview')) {
      return json({
        total_submissions: 5,
        pending_verification: 2,
        under_review: 1,
        additional_info_required: 0,
        approved: 1,
        rejected: 1,
        incomplete_submissions: 2,
        expired_documents: 1,
        expiring_soon_documents: 1,
        requiring_manual_review: 2,
      });
    }
    if (path.includes('/api/kyc/admin/submissions/41')) {
      return json({
        submission: {
          id: 41,
          tenant_id: 1,
          kyc_code: 'KYC-1-0041',
          entity_type: 'staff',
          entity_id: 102,
          applicant_name: 'Vikram Nair',
          applicant_email: 'vikram@uniex.in',
          applicant_phone: '9876543210',
          applicant_code: 'EMP-0102',
          status: 'submitted',
          document_categories: ['identity'],
          document_count: 1,
          total_history_count: 1,
          missing_required_docs: ['aadhaar'],
          is_incomplete: true,
          assigned_reviewer_id: null,
          assigned_reviewer_name: null,
          submitted_at: '2026-02-01T00:00:00',
          reviewed_at: null,
          approved_at: null,
          rejected_at: null,
          earliest_expiry_at: '2030-01-01T00:00:00',
          has_expired_doc: false,
          has_expiring_soon_doc: false,
          requires_manual_review: true,
          manual_review_reason: 'Duplicate document hash flagged',
          rejection_reason: null,
          resubmission_count: 0,
          created_at: '2026-02-01T00:00:00',
          updated_at: '2026-02-01T00:00:00',
        },
        reviewer_notes: null,
        documents: [
          {
            id: 90,
            submission_id: 41,
            user_id: 102,
            entity_type: 'staff',
            entity_id: 102,
            doc_category: 'identity',
            doc_type: 'pan',
            doc_number_masked: 'XXXXXX234F',
            issuing_authority: 'Income Tax Dept',
            issue_date: '2024-01-10T00:00:00',
            expires_at: '2030-01-10T00:00:00',
            is_expired: false,
            days_to_expiry: 1100,
            file_url: '/api/kyc/view/90?token=abc',
            file_name: 'pan.png',
            mime_type: 'image/png',
            size_bytes: 2048,
            status: 'pending',
            is_valid: null,
            is_superseded: false,
            rejection_reason: null,
            reviewer_notes: null,
            reviewed_by_id: null,
            reviewed_at: null,
            created_at: '2026-02-01T00:00:00',
          },
        ],
        historical_documents: [],
        audit_history: [{ id: 1, action: 'kyc_submission.document_uploaded', actor_email: 'admin@uniex.in', actor_role: 'admin', reason: null, old_value: null, new_value: '{}', created_at: '2026-02-01T00:00:00' }],
      });
    }
    if (path.includes('/api/kyc/admin/submissions')) {
      return json({
        total: 1,
        skip: 0,
        limit: 20,
        items: [
          {
            id: 41,
            tenant_id: 1,
            kyc_code: 'KYC-1-0041',
            entity_type: 'staff',
            entity_id: 102,
            applicant_name: 'Vikram Nair',
            applicant_email: 'vikram@uniex.in',
            applicant_phone: '9876543210',
            applicant_code: 'EMP-0102',
            status: 'submitted',
            document_categories: ['identity'],
            document_count: 1,
            total_history_count: 1,
            missing_required_docs: ['aadhaar'],
            is_incomplete: true,
            assigned_reviewer_id: null,
            assigned_reviewer_name: null,
            submitted_at: '2026-02-01T00:00:00',
            reviewed_at: null,
            approved_at: null,
            rejected_at: null,
            earliest_expiry_at: '2030-01-01T00:00:00',
            has_expired_doc: false,
            has_expiring_soon_doc: false,
            requires_manual_review: true,
            manual_review_reason: 'Duplicate document hash flagged',
            rejection_reason: null,
            resubmission_count: 0,
            created_at: '2026-02-01T00:00:00',
            updated_at: '2026-02-01T00:00:00',
          },
        ],
      });
    }
    if (path.includes('/api/admin/staff')) {
      return json({ total: 1, items: [{ id: 1, full_name: 'Admin', email: 'admin@uniex.in', role: 'admin', is_active: true, employee_code: 'EMP-0001' }] });
    }
    if (path.includes('/api/kyc/admin/agent/query')) {
      return json({
        intent: 'inspect_submission',
        reply: 'KYC Review Summary for Vikram Nair (KYC-1-0041): Missing required aadhaar.',
        requires_human_review: true,
        data: { recommendation: 'MANUAL_REVIEW_REQUIRED', missing_docs: ['aadhaar'] },
      });
    }
    return json({});
  };
  return calls;
}

test('KycDossiersWorkspace & KycVerificationAgentPanel render 9 KPIs, review drawer, and assistive agent', async () => {
  const calls = installMockFetch();
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(KycDossiersWorkspace));
  await flush();
  await flush();

  assert.match(host.textContent || '', /Total Submissions/);
  assert.match(host.textContent || '', /Expiring Soon/);
  assert.match(host.textContent || '', /KYC-1-0041/);
  assert.match(host.textContent || '', /Vikram Nair/);

  const reviewBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Review Dossier'));
  assert.ok(reviewBtn);
  reviewBtn.click();
  await flush();
  await flush();
  assert.match(document.body.textContent || '', /XXXXXX234F/);
  assert.match(document.body.textContent || '', /Flagged for Manual Review/);

  const agentHost = document.createElement('div');
  document.body.appendChild(agentHost);
  const agentRoot = createRoot(agentHost);
  agentRoot.render(React.createElement(KycVerificationAgentPanel));
  await flush();
  const pill = Array.from(agentHost.querySelectorAll('button')).find((b) => b.textContent?.includes('E-102'));
  assert.ok(pill);
  pill.click();
  await flush();
  await flush();
  assert.ok(calls.some((c) => c.url.includes('/api/kyc/admin/agent/query') && c.method === 'POST'));
  assert.match(agentHost.textContent || '', /MANUAL_REVIEW_REQUIRED/);

  root.unmount();
  agentRoot.unmount();
  host.remove();
  agentHost.remove();
});
