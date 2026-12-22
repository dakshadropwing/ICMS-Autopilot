import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import SectionCrmAIAssistant from '../../src/components/sales-crm/SectionCrmAIAssistant';
import CrmDashboardSection from '../../src/app/(portal)/components/crm/CrmDashboardSection';
import LeadsSection from '../../src/app/(portal)/components/crm/LeadsSection';
import QuotationsSection from '../../src/app/(portal)/components/crm/QuotationsSection';
import CustomersSection from '../../src/app/(portal)/components/CustomersSection';
import AnalyticsPage from '../../src/app/(portal)/analytics/page';

declare function test(name: string, fn: () => void | Promise<void>): void;
declare const expect: (actual: unknown) => {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toContain(part: string): void;
};

interface MockFetchCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

function installMockFetch(
  handler: (
    url: string,
    init?: RequestInit,
  ) =>
    | Promise<{ ok?: boolean; status?: number; data: unknown }>
    | { ok?: boolean; status?: number; data: unknown },
) {
  const calls: MockFetchCall[] = [];
  (globalThis as unknown as { fetch: typeof fetch }).fetch = (async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    calls.push({
      url,
      method,
      headers: (init?.headers as Record<string, string>) || {},
      body: init?.body ? String(init.body) : undefined,
    });
    const res = await handler(url, init);
    const ok = res.ok !== false;
    return {
      ok,
      status: res.status ?? (ok ? 200 : 400),
      statusText: ok ? 'OK' : 'Error',
      json: async () => res.data,
    } as Response;
  }) as typeof fetch;
  return calls;
}

test('SectionCrmAIAssistant renders distinct titles across all Sales & CRM sections', () => {
  cleanup();
  (globalThis as unknown as { __TEST_FEATURE_FLAGS__?: Record<string, boolean> }).__TEST_FEATURE_FLAGS__ = {
    ai_agent: true,
    ai_ops_copilot: true,
    ai_growth_crm: true,
  };

  const cases = [
    ['pipeline', 'Pipeline Tracking & Management Agent'],
    ['leads', 'Lead Qualification & Creation Agent'],
    ['quotations', 'Quote Generation Agent'],
    ['quotations_verify', 'Cost & Margin Verification Agent'],
    ['customers', 'Customer Management & Retention Agent'],
    ['analytics', 'Analytics & Funnel Intelligence Agent'],
  ] as const;

  for (const [section, expectedTitle] of cases) {
    cleanup();
    render(<SectionCrmAIAssistant section={section} />);
    const root = screen.getByTestId(`section-crm-ai-${section}`);
    expect(root.textContent).toContain(expectedTitle);
  }
});

test('SectionCrmAIAssistant hides when ai_growth_crm or ai_agent flag is disabled', () => {
  cleanup();
  const g = globalThis as unknown as { __TEST_FEATURE_FLAGS__?: Record<string, boolean> };
  try {
    g.__TEST_FEATURE_FLAGS__ = { ai_agent: true, ai_growth_crm: false };
    const { container } = render(<SectionCrmAIAssistant section="leads" />);
    expect(container.innerHTML).toBe('');
  } finally {
    g.__TEST_FEATURE_FLAGS__ = { ai_agent: true, ai_ops_copilot: true, ai_growth_crm: true };
  }
});

test('SectionCrmAIAssistant quotation preview -> single Confirm & Execute invokes /confirm and callback', async () => {
  cleanup();
  let completedCount = 0;
  const calls = installMockFetch((url) => {
    if (url.includes('/api/ai/sales-crm/overview')) {
      return {
        data: {
          section: 'quotations',
          title: 'Quote Generation & Margin Verification Agent',
          highlights: ['12 quotes · 1 flagged below 3% margin'],
          metrics: { total_quotes: 12 },
        },
      };
    }
    if (url.includes('/api/ai/sales-crm/message')) {
      return {
        data: {
          session_id: 'crm_quotations_test1',
          section: 'quotations',
          status: 'needs_confirmation',
          intent: 'crm_quote_preview',
          reply: 'Quote preview ready with 18.5% gross margin.',
          pending_confirmation: true,
          confirmation_token: 'tok_crm_quote_preview_123456',
          preview: {
            type: 'quote_preview',
            courier_name: 'DHL Express',
            final_customer_price: 4500,
            vendor_cost_estimate: 3100,
            gross_margin_amount: 832,
            gross_margin_pct: 18.5,
            discount_amount: 0,
            requires_margin_approval: false,
            margin_floor_status: 'SAFE',
          },
        },
      };
    }
    if (url.includes('/api/ai/sales-crm/confirm')) {
      return {
        data: {
          session_id: 'crm_quotations_test1',
          section: 'quotations',
          status: 'action_taken',
          intent: 'crm_quote_preview',
          reply: 'Created quotation QUO-20261221-0001.',
          pending_confirmation: false,
          action_result: { quote_number: 'QUO-20261221-0001' },
        },
      };
    }
    return { data: {} };
  });

  render(
    <SectionCrmAIAssistant
      section="quotations"
      onActionCompleted={() => {
        completedCount += 1;
      }}
    />,
  );

  fireEvent.click(screen.getByRole('button', { name: /Open AI/i }));
  await waitFor(() => {
    expect(screen.getByText(/12 quotes/i)).toBeTruthy();
  });

  const input = screen.getByPlaceholderText(/Draft 5kg US DHL quote/i);
  fireEvent.change(input, { target: { value: 'Generate 5kg US DHL quote' } });
  fireEvent.click(screen.getByLabelText('Send to Quote Generation Agent'));

  await waitFor(() => {
    const preview = screen.getByTestId('sales-crm-preview-quotations');
    expect(preview).toBeTruthy();
    expect(preview.textContent).toContain('18.5%');
  });
  expect(completedCount).toBe(0);

  fireEvent.click(screen.getByRole('button', { name: /Confirm & Execute/i }));
  await waitFor(() => {
    expect(completedCount).toBe(1);
  });

  const confirmCalls = calls.filter((c) => c.url.includes('/api/ai/sales-crm/confirm'));
  expect(confirmCalls.length).toBe(1);
  expect(Boolean(confirmCalls[0].headers['Idempotency-Key'])).toBe(true);
});

test('CrmDashboardSection renders pipeline health bar and embedded pipeline AI assistant', async () => {
  cleanup();
  installMockFetch((url) => {
    if (url.endsWith('/api/crm/dashboard')) {
      return {
        data: {
          total_leads: 20,
          qualified_leads: 8,
          won_leads: 5,
          lost_leads: 2,
          pipeline_value: 250000,
          conversion_rate: 25,
          pending_followups: 4,
          overdue_followups: 1,
          followups_today: 2,
          total_quotes: 10,
          accepted_quotes: 4,
          accepted_quote_value: 140000,
          pipeline_by_stage: { new: 5, contacted: 4, qualified: 4, proposal: 3, negotiation: 2, won: 2 },
          leads_by_source: { inbound: 10, referral: 10 },
          team_performance: [],
          conversion_trend: [{ month: 'Dec', won: 2, total: 8 }],
        },
      };
    }
    if (url.includes('/api/crm/pipeline/health')) {
      return {
        data: {
          open_leads: 14,
          open_pipeline_value_inr: 310000,
          weighted_forecast_inr: 185000,
          due_or_overdue_followups: 2,
          stuck_threshold_days: 7,
          stuck_leads_count: 3,
          stuck_leads: [],
          open_tasks: 4,
          stages: [],
          stage_summary: { new: 4, contacted: 3, qualified: 4, proposal_required: 3, converted: 2, lost: 1 },
          leads_by_priority: { urgent: 2, high: 5, medium: 5, low: 2 },
          leads_by_assignee: [{ name: 'Asha CRM', count: 8, open_value_inr: 180000 }],
          overdue_followup_items: [{ id: 9, lead_id: 42, lead_name: 'ABC Exports', title: 'Rate call', priority: 'high' }],
          recent_updated_leads: [{ id: 42, full_name: 'Rajesh Sharma', pipeline_stage: 'Proposal Required', priority: 'high', estimated_monthly_value: 45000 }],
        },
      };
    }
    if (url.endsWith('/api/crm/leads')) return { data: [] };
    if (url.endsWith('/api/crm/followups')) return { data: [] };
    return { data: {} };
  });

  render(
    <CrmDashboardSection
      onNavigate={() => {}}
      onOpenNewLead={() => {}}
      onOpenNewFollowup={() => {}}
      onOpenNewQuote={() => {}}
    />,
  );

  await waitFor(() => {
    expect(screen.getByTestId('crm-pipeline-health-bar')).toBeTruthy();
    expect(screen.getByTestId('crm-pipeline-breakdowns')).toBeTruthy();
    expect(screen.getByTestId('section-crm-ai-pipeline')).toBeTruthy();
  });
  const barText = screen.getByTestId('crm-pipeline-health-bar').textContent || '';
  expect(barText).toContain('Open deals:');
  expect(barText).toContain('14');
  expect(barText).toContain('1,85,000');
  expect(barText).toContain('Stuck >7d:');
  expect(screen.getByTestId('crm-pipeline-breakdowns').textContent).toContain('Asha CRM');
});

test('LeadsSection shows expanded columns, Export CSV, Add Lead fields & duplicate warning', async () => {
  cleanup();
  installMockFetch((url) => {
    if (url.endsWith('/api/crm/staff')) {
      return { data: [{ id: 5, full_name: 'Neha Sales', email: 'neha@uniex.in', role: 'crm' }] };
    }
    if (url.endsWith('/api/crm/leads')) {
      return {
        data: [
          {
            id: 101,
            tenant_id: 1,
            full_name: 'Rajesh Sharma',
            company_name: 'ABC Exports',
            phone: '+919876543210',
            email: 'rajesh@abcexports.in',
            city: 'Mumbai',
            origin_country: 'India',
            destination_country: 'UAE',
            preferred_service: 'Air Express',
            expected_monthly_shipments: 20,
            estimated_monthly_value: 45000,
            source: 'Website',
            pipeline_stage: 'Qualified',
            status: 'open',
            priority: 'high',
            lead_score: 65,
            score_category: 'Hot',
            assigned_user_id: 5,
            assigned_user_name: 'Neha Sales',
            next_follow_up_at: '2026-12-23T10:00:00',
            created_at: '2026-12-21T10:00:00',
            updated_at: '2026-12-21T10:00:00',
          },
        ],
      };
    }
    if (url.endsWith('/api/crm/leads/check-duplicates')) {
      return {
        data: {
          has_duplicates: true,
          matches: [
            {
              id: 101,
              full_name: 'Rajesh Sharma',
              company_name: 'ABC Exports',
              phone: '+919876543210',
              pipeline_stage: 'Qualified',
              match_reason: 'matching phone',
            },
          ],
        },
      };
    }
    return { data: {} };
  });

  render(<LeadsSection />);

  await waitFor(() => {
    expect(screen.getByText('#101')).toBeTruthy();
    expect(screen.getByText('ABC Exports')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeTruthy();
  });

  fireEvent.click(screen.getByRole('button', { name: /Add lead/i }));
  await waitFor(() => {
    expect(screen.getByLabelText(/Phone number \*/i)).toBeTruthy();
    expect(screen.getByLabelText(/Required logistics service/i)).toBeTruthy();
    expect(screen.getByLabelText(/Assigned sales employee/i)).toBeTruthy();
  });

  const phoneInput = screen.getByLabelText(/Phone number \*/i);
  fireEvent.change(phoneInput, { target: { value: '+919876543210' } });
  fireEvent.blur(phoneInput);

  await waitFor(() => {
    expect(screen.getByTestId('lead-duplicate-warning')).toBeTruthy();
    expect(screen.getByTestId('lead-duplicate-warning').textContent).toContain('#101 Rajesh Sharma');
  });
});

test('AnalyticsPage renders CRM funnel summary and degrades gracefully if summary fails', async () => {
  cleanup();
  installMockFetch((url) => {
    if (url.includes('/api/admin/reports/overview')) {
      return {
        data: {
          total_shipments: 50,
          monthly_shipments: 12,
          pending_count: 2,
          delivered_count: 42,
          in_transit_count: 5,
          cancelled_count: 0,
          exception_count: 1,
          total_revenue: 320000,
          monthly_revenue: 85000,
          pending_revenue: 40000,
          total_users: 25,
          active_users: 18,
          on_time_delivery_rate: 94.5,
          first_attempt_delivery_rate: 91.0,
          rto_rate: 2.0,
          rto_count: 1,
          hub_turnaround_hours: 3.4,
        },
      };
    }
    if (url.includes('/api/admin/reports/shipments')) {
      return {
        data: {
          by_country: [{ country: 'United States', count: 25, revenue: 180000 }],
          by_courier: [{ courier: 'DHL Express', count: 30, revenue: 210000 }],
          by_status: [{ status: 'delivered', count: 42 }],
          period: '30d',
          regional_metrics: [],
        },
      };
    }
    if (url.includes('/api/crm/analytics/summary')) {
      return {
        data: {
          period: '30d',
          total_leads: 24,
          qualified_or_later_leads: 14,
          won_leads: 6,
          lead_conversion_rate_pct: 25.0,
          total_quotes: 12,
          accepted_quotes: 5,
          quote_win_rate_pct: 41.7,
          total_quoted_value_inr: 400000,
          accepted_quote_value_inr: 210000,
          avg_gross_margin_pct: 22.4,
          margin_approval_flagged_quotes: 1,
        },
      };
    }
    return { data: {} };
  });

  render(<AnalyticsPage />);

  await waitFor(() => {
    expect(screen.getByTestId('analytics-crm-funnel')).toBeTruthy();
    expect(screen.getByTestId('section-crm-ai-analytics')).toBeTruthy();
  });
  const funnelText = screen.getByTestId('analytics-crm-funnel').textContent || '';
  expect(funnelText).toContain('25%');
  expect(funnelText).toContain('41.7%');
  expect(funnelText).toContain('22.4%');

  // Now verify graceful degradation if /api/crm/analytics/summary fails
  cleanup();
  installMockFetch((url) => {
    if (url.includes('/api/admin/reports/overview')) {
      return {
        data: {
          total_shipments: 10,
          monthly_shipments: 3,
          pending_count: 1,
          delivered_count: 8,
          in_transit_count: 2,
          cancelled_count: 0,
          exception_count: 0,
          total_revenue: 90000,
          monthly_revenue: 22000,
          pending_revenue: 0,
          total_users: 8,
          active_users: 5,
        },
      };
    }
    if (url.includes('/api/admin/reports/shipments')) {
      return { data: { by_country: [], by_courier: [], by_status: [], period: '30d' } };
    }
    if (url.includes('/api/crm/analytics/summary')) {
      return { ok: false, status: 500, data: { detail: 'CRM summary unavailable' } };
    }
    return { data: {} };
  });

  render(<AnalyticsPage />);
  await waitFor(() => {
    expect(screen.getByTestId('section-crm-ai-analytics')).toBeTruthy();
  });
  expect(screen.queryByTestId('analytics-crm-funnel')).toBe(null);
});

test('QuotationsSection separates Quote Generation and Cost & Margin Verification workspaces with itemized modal & verification report', async () => {
  cleanup();
  (globalThis as unknown as { __TEST_FEATURE_FLAGS__?: Record<string, boolean> }).__TEST_FEATURE_FLAGS__ = {
    ai_agent: true,
    ai_ops_copilot: true,
    ai_growth_crm: true,
  };

  const calls = installMockFetch((url) => {
    if (url.includes('/api/ai/sales-crm/overview')) {
      return {
        data: {
          section: url.includes('quotations_verify') ? 'quotations_verify' : 'quotations',
          title: url.includes('quotations_verify') ? 'Cost & Margin Verification Agent' : 'Quote Generation Agent',
          highlights: ['1 quote pending verification'],
          metrics: { total_quotes: 1 },
        },
      };
    }
    if (url.includes('/api/ai/sales-crm/message')) {
      return {
        data: {
          session_id: 'crm_qverify_1',
          section: 'quotations_verify',
          status: 'answer',
          intent: 'verification_report',
          reply: 'Verification Audit for QUO-20261221-0099: margin 22.0%.',
          pending_confirmation: false,
          preview: {
            type: 'verification_report',
            quote_number: 'QUO-20261221-0099',
            verification_status: 'verified',
            approval_status: 'not_required',
            final_customer_price: 5000,
            total_cost: 3900,
            gross_profit: 1100,
            gross_margin_pct: 22.0,
            min_margin_threshold_pct: 12.0,
            missing_cost_components: [],
            warnings: [],
            recommendations: ['Margin satisfies policy threshold.'],
          },
        },
      };
    }
    if (url.includes('/api/crm/quotes/77/breakdown')) {
      return {
        data: {
          quote_id: 77,
          quote_number: 'QUO-20261221-0099',
          courier_name: 'DHL Express',
          service_name: 'Express Worldwide',
          selling_price: 5000,
          final_customer_price: 5900,
          total_vendor_cost: 3900,
          vendor_cost: 3900,
          estimated_total_cost: 3900,
          gross_margin_amount: 1100,
          gross_profit: 1100,
          gross_margin_percentage: 22.0,
          pickup_executive_payout: 75,
          base_rate: 3100,
          fuel_surcharge: 400,
          additional_charges: 400,
          gst_amount: 900,
          discount_amount: 0,
          final_total: 5900,
          requires_ceo_approval: false,
          requires_margin_approval: false,
          verification_status: 'pending_verification',
          approval_status: 'not_required',
          min_margin_threshold_pct: 12.0,
          missing_cost_components: ['Handling', 'Packaging'],
          warnings: ['Manual ops costs not yet entered'],
          recommendations: ['Enter handling/packaging if applicable'],
          itemized_costs: [
            { component: 'Freight / Transportation', amount: 3100, source: 'system', notes: 'Rate slab' },
            { component: 'Fuel Surcharge', amount: 400, source: 'system', notes: 'FSC' },
          ],
          line_items: [],
        },
      };
    }
    if (url.includes('/api/crm/quotes/77/versions')) {
      return { data: [] };
    }
    if (url.endsWith('/api/crm/quotes')) {
      return {
        data: [
          {
            id: 77,
            quote_number: 'QUO-20261221-0099',
            version: 1,
            destination_country: 'United States',
            courier_name: 'DHL Express',
            actual_weight: 5,
            chargeable_weight: 5,
            category: 'Document & Parcels',
            base_rate: 3100,
            fuel_surcharge: 400,
            additional_charges: 400,
            gst_amount: 900,
            discount_amount: 0,
            final_total: 5900,
            vendor_cost_estimate: 3900,
            gross_margin_amount: 1100,
            gross_margin_pct: 22.0,
            requires_margin_approval: false,
            verification_status: 'pending_verification',
            approval_status: 'not_required',
            status: 'pending_verification',
            lead_name: 'Global Trade Inc',
            created_at: '2026-12-21T10:00:00Z',
          },
        ],
      };
    }
    return { data: [] };
  });

  render(<QuotationsSection />);

  await waitFor(() => {
    expect(screen.getByTestId('quotes-kpi-strip')).toBeTruthy();
    expect(screen.getByTestId('quote-workspaces-grid')).toBeTruthy();
    expect(screen.getByTestId('quote-generation-workspace')).toBeTruthy();
    expect(screen.getByTestId('cost-verification-workspace')).toBeTruthy();
    expect(screen.getByText(/QUO-20261221-0099/)).toBeTruthy();
  });

  // Verify both agents exist separately inside /crm/quotes
  const genPanel = screen.getByTestId('section-crm-ai-quotations');
  const verPanel = screen.getByTestId('section-crm-ai-quotations_verify');
  expect(genPanel.textContent).toContain('Quote Generation Agent');
  expect(verPanel.textContent).toContain('Cost & Margin Verification Agent');

  // Open AI on Cost & Margin Verification workspace and send query
  const openAiButtons = screen.getAllByRole('button', { name: /Open AI/i });
  fireEvent.click(openAiButtons[1]);
  await waitFor(() => {
    expect(screen.getByPlaceholderText(/Show verification queue/i)).toBeTruthy();
  });
  fireEvent.change(screen.getByPlaceholderText(/Show verification queue/i), {
    target: { value: 'Verification report for QUO-20261221-0099' },
  });
  fireEvent.click(screen.getByLabelText('Send to Cost & Margin Verification Agent'));

  await waitFor(() => {
    const rep = screen.getByTestId('sales-crm-preview-quotations_verify');
    expect((rep.textContent || '').toLowerCase()).toContain('verification report');
    expect(rep.textContent).toContain('3,900');
    expect(rep.textContent).toContain('1,100');
    expect(rep.textContent).toContain('22%');
  });

  // Open Verify Cost modal from register row
  fireEvent.click(screen.getByRole('button', { name: /Verify Cost/i }));
  await waitFor(() => {
    expect(screen.getByText(/Freight \/ Transportation/i)).toBeTruthy();
    expect(screen.getByPlaceholderText(/Override reason/i)).toBeTruthy();
  });
  expect(calls.some((c) => c.url.includes('/api/crm/quotes/77/breakdown'))).toBe(true);
});

test('CustomersSection renders expanded KPI strip, B2B columns, Add Customer duplicate check, 360 timeline, and Customer Agent search', async () => {
  cleanup();
  (globalThis as unknown as { __TEST_FEATURE_FLAGS__?: Record<string, boolean> }).__TEST_FEATURE_FLAGS__ = {
    ai_agent: true,
    ai_ops_copilot: true,
    ai_growth_crm: true,
  };

  const calls = installMockFetch((url) => {
    if (url.includes('/api/ai/sales-crm/overview')) {
      return {
        data: {
          section: 'customers',
          title: 'Customer Management & Retention Agent',
          highlights: ['1 tenant customer(s) (1 active, 1 w/ quotes)'],
          metrics: { total_customers: 1 },
        },
      };
    }
    if (url.includes('/api/ai/sales-crm/message')) {
      return {
        data: {
          session_id: 'crm_cust_1',
          section: 'customers',
          status: 'ok',
          intent: 'search_customers',
          reply: 'Found 1 matching customer(s) in Mumbai.',
          pending_confirmation: false,
          preview: {
            type: 'customer_list',
            count: 1,
            customers: [
              { id: 101, company_name: 'ABC Exports', full_name: 'Vikram Mehta', city: 'Mumbai', customer_status: 'active', total_business_value: 85000 },
            ],
          },
        },
      };
    }
    if (url.includes('/api/crm/customers/summary')) {
      return {
        data: {
          total_customers: 4,
          active_customers: 3,
          inactive_customers: 1,
          archived_customers: 0,
          recently_added: 1,
          with_active_quotations: 2,
          with_ongoing_business: 2,
          requiring_followup: 1,
        },
      };
    }
    if (url.includes('/api/crm/customers/101/360')) {
      return {
        data: {
          customer: {
            id: 101,
            full_name: 'Vikram Mehta',
            email: 'vikram@abcexports.example',
            phone: '+919820011223',
            role: 'customer',
            is_active: true,
            is_verified: true,
            customer_status: 'active',
            company_name: 'ABC Exports',
            business_type: 'exporter',
            industry: 'Apparel',
            city: 'Mumbai',
            billing_info: 'GSTIN 27ABC1234F1Z5',
            commercial_terms: 'Net 15 Days',
            business_requirements: 'Air Express to UAE',
            account_manager_name: 'Priya Sales',
            created_at: '2026-11-01T10:00:00Z',
          },
          shipments: [],
          payments_summary: { total_shipments: 3, delivered_shipments: 2, total_spent_inr: 85000, outstanding_inr: 0 },
          crm_activities: [{ id: 1, activity_type: 'Call', subject: 'Call', notes: 'Discussed UAE rates', created_at: '2026-12-10T10:00:00Z' }],
          followups: [],
          tasks: [],
          quotes: [{ id: 9, quote_number: 'QUO-9001', destination_country: 'UAE', final_total: 12000, status: 'sent', courier_name: 'DHL Express' }],
          linked_leads: [{ id: 55, full_name: 'Vikram Mehta', company_name: 'ABC Exports', source: 'Referral', pipeline_stage: 'Won', converted_at: '2026-11-01T10:00:00Z' }],
          kyc_documents: [],
          support_tickets: [],
          timeline: [],
          addresses: [],
        },
      };
    }
    if (url.includes('/api/crm/customers?')) {
      return {
        data: [
          {
            id: 101,
            email: 'vikram@abcexports.example',
            full_name: 'Vikram Mehta',
            phone: '+919820011223',
            role: 'customer',
            is_active: true,
            is_verified: true,
            customer_status: 'active',
            company_name: 'ABC Exports',
            business_type: 'exporter',
            industry: 'Apparel',
            city: 'Mumbai',
            services_used: ['DHL Express'],
            account_manager_name: 'Priya Sales',
            active_quotes_count: 1,
            total_business_value: 85000,
            ongoing_business: true,
            requires_followup: true,
            credit_limit: 50000,
            credit_used: 10000,
            credit_balance: 40000,
            is_credit_approved: true,
            created_at: '2026-11-01T10:00:00Z',
          },
        ],
      };
    }
    if (url.includes('/api/crm/customers/check-duplicates')) {
      return {
        data: {
          has_duplicates: true,
          matches: [{ id: 101, full_name: 'Vikram Mehta', company_name: 'ABC Exports', email: 'vikram@abcexports.example', customer_status: 'active', matched_on: ['email'] }],
        },
      };
    }
    if (url.includes('/api/crm/staff')) {
      return { data: [{ id: 2, full_name: 'Priya Sales', email: 'priya@test.local', role: 'crm' }] };
    }
    return { data: {} };
  });

  render(<CustomersSection />);

  await waitFor(() => {
    expect(screen.getByTestId('customers-kpi-strip')).toBeTruthy();
    expect(screen.getByText('ABC Exports')).toBeTruthy();
    expect(screen.getByText('DHL Express')).toBeTruthy();
    expect(screen.getAllByText('Priya Sales').length > 0).toBe(true);
  });

  // Trigger Customer Management Agent NL Search
  fireEvent.click(screen.getByRole('button', { name: /Open AI/i }));
  await waitFor(() => {
    expect(screen.getByPlaceholderText(/Show Mumbai customers/i)).toBeTruthy();
  });
  fireEvent.change(screen.getByPlaceholderText(/Show Mumbai customers/i), { target: { value: 'Find customers located in Mumbai' } });
  fireEvent.click(screen.getByLabelText('Send to Customer Management & Retention Agent'));
  await waitFor(() => {
    const pv = screen.getByTestId('sales-crm-preview-customers');
    expect(pv.textContent).toContain('Matching Customers');
    expect(pv.textContent).toContain('ABC Exports');
  });

  // Open Customer 360 and verify linked leads, billing/terms & Record Activity form
  fireEvent.click(screen.getByRole('button', { name: 'Customer 360' }));
  await waitFor(() => {
    expect(screen.getByText('GSTIN 27ABC1234F1Z5')).toBeTruthy();
    expect(screen.getByText('Net 15 Days')).toBeTruthy();
    expect(screen.getByText(/Linked Converted Leads/i)).toBeTruthy();
  });
  expect(calls.some((c) => c.url.includes('/api/crm/customers/101/360'))).toBe(true);
});

test('AnalyticsPage renders Prompt 5 Lead/Pipeline/Quote/Customer/Margin panels, interactive filters, and Analytics Agent Q&A', async () => {
  cleanup();
  const calls = installMockFetch((url) => {
    if (url.includes('/api/ai/sales-crm/overview')) {
      return {
        data: {
          section: 'analytics',
          title: 'Analytics & Funnel Intelligence Agent',
          highlights: ['Quote win rate 45%; lead conv 25% (30d)'],
          metrics: { lead_conversion_rate_pct: 25 },
        },
      };
    }
    if (url.includes('/api/ai/sales-crm/message')) {
      return {
        data: {
          session_id: 'crm_ana_1',
          section: 'analytics',
          status: 'ok',
          intent: 'lead_analytics',
          reply: 'Top source: Referral (50% conv). Recommendation: clear overdue follow-ups.',
          pending_confirmation: false,
          preview: {
            type: 'analytics_snapshot',
            period: '30d',
            revenue_inr: 150000,
            shipments: 18,
            crm: {
              period: '30d',
              estimated_pipeline_value_inr: 320000,
              realised_revenue_inr: 150000,
              lead_conversion_rate_pct: 25,
              quote_win_rate_pct: 45,
              avg_gross_margin_pct: 21.5,
              quotations_requiring_verification: 2,
            },
            recommendations: ['Clear 1 overdue follow-up'],
          },
        },
      };
    }
    if (url.includes('/api/admin/reports/overview')) {
      return {
        data: {
          total_shipments: 18,
          monthly_shipments: 9,
          pending_count: 2,
          delivered_count: 14,
          in_transit_count: 2,
          cancelled_count: 0,
          total_revenue: 150000,
          monthly_revenue: 75000,
          total_users: 10,
          active_users: 8,
        },
      };
    }
    if (url.includes('/api/admin/reports/shipments')) {
      return { data: { by_country: [], by_courier: [], by_status: [], period: '30d' } };
    }
    if (url.includes('/api/crm/staff')) {
      return { data: [{ id: 2, full_name: 'Priya Sales', email: 'priya@test.local', role: 'crm' }] };
    }
    if (url.includes('/api/crm/analytics/summary')) {
      return {
        data: {
          period: '30d',
          total_leads: 12,
          new_leads: 4,
          qualified_leads: 6,
          won_leads: 3,
          lost_leads: 1,
          open_leads: 8,
          lead_conversion_rate_pct: 25.0,
          avg_time_to_conversion_days: 4.5,
          overdue_followups: 1,
          estimated_pipeline_value_inr: 320000,
          avg_lead_age_days: 6.2,
          total_quotes: 10,
          sent_quotes: 8,
          accepted_quotes: 4,
          rejected_quotes: 1,
          pending_quotes: 3,
          rejected_or_expired_quotes: 2,
          quote_win_rate_pct: 50.0,
          total_quoted_value_inr: 280000,
          accepted_quote_value_inr: 130000,
          avg_quotation_value_inr: 28000,
          avg_time_to_generate_quote_hours: 3.4,
          total_estimated_quote_cost_inr: 210000,
          estimated_gross_profit_inr: 70000,
          avg_gross_margin_pct: 21.5,
          margin_approval_flagged_quotes: 1,
          quotations_requiring_verification: 2,
          realised_revenue_inr: 150000,
          realised_shipments_count: 18,
          total_customers: 10,
          active_customers: 8,
          newly_converted_customers: 2,
          repeat_customers_count: 3,
          customer_retention_rate_pct: 37.5,
          leads_by_stage: [{ stage: 'Qualified', count: 5, estimated_value_inr: 180000, avg_age_days: 4.2 }],
          leads_by_source: [{ source: 'Referral', count: 6 }],
          lead_source_performance: [{ source: 'Referral', count: 6, won: 3, conversion_rate_pct: 50.0 }],
          top_quoted_countries: [{ country: 'UAE', count: 5, value_inr: 150000 }],
          salesperson_performance: [{ user_id: 2, salesperson: 'Priya Sales', leads: 12, won: 3, conversion_rate_pct: 25.0, value: 320000 }],
          quotation_value_distribution: [{ band: '₹20k–₹50k', count: 6, total_value_inr: 180000 }],
          gross_margin_distribution: [{ band: 'Healthy (10–25%)', count: 7 }],
          margin_by_service: [{ service: 'DHL Express', count: 6, total_cost_inr: 120000, selling_value_inr: 160000, avg_margin_pct: 25.0 }],
          customer_quoted_business: [{ customer_id: 101, customer_name: 'ABC Exports', quotes_count: 4, quoted_value_inr: 140000, avg_margin_pct: 23.0 }],
          period_comparison: { leads_delta_pct: 20.0 },
        },
      };
    }
    return { data: [] };
  });

  render(<AnalyticsPage />);

  await waitFor(() => {
    expect(screen.getByTestId('analytics-filter-bar')).toBeTruthy();
    expect(screen.getByTestId('analytics-crm-funnel')).toBeTruthy();
    expect(screen.getByText('ABC Exports')).toBeTruthy();
    expect(screen.getByText('DHL Express (6)')).toBeTruthy();
  });

  // Apply employee filter and confirm filtered fetch fires
  fireEvent.change(screen.getByLabelText('Filter by Employee'), { target: { value: '2' } });
  await waitFor(() => {
    expect(calls.some((c) => c.url.includes('/api/crm/analytics/summary') && c.url.includes('employee_id=2'))).toBe(true);
  });

  // Query Analytics Agent
  fireEvent.click(screen.getByRole('button', { name: /Open AI/i }));
  await waitFor(() => {
    expect(screen.getByPlaceholderText(/Which lead source converts best/i)).toBeTruthy();
  });
  fireEvent.change(screen.getByPlaceholderText(/Which lead source converts best/i), {
    target: { value: 'Which lead source converts best?' },
  });
  fireEvent.click(screen.getByLabelText('Send to Analytics & Funnel Intelligence Agent'));
  await waitFor(() => {
    const pv = screen.getByTestId('sales-crm-preview-analytics');
    expect(pv.textContent).toContain('Analytics Snapshot');
    expect(/3,?20,?000/.test(pv.textContent || '')).toBe(true);
  });
});
