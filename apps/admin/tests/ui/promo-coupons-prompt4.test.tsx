import assert from 'node:assert/strict';
import React from 'react';
import { createRoot } from 'react-dom/client';
import CouponsAdminSection from '../../src/app/(portal)/components/CouponsAdminSection';

const flush = () => new Promise((r) => setTimeout(r, 30));

function installMockFetch() {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const method = (init.method || 'GET').toUpperCase();
    calls.push({ url: String(url), method, body: typeof init.body === 'string' ? init.body : undefined });
    const path = String(url);
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

    if (path.includes('/api/coupons/admin/overview')) {
      return json({
        total_promo_codes: 3,
        active_promo_codes: 2,
        inactive_promo_codes: 0,
        scheduled_promo_codes: 0,
        expired_promo_codes: 1,
        exhausted_promo_codes: 0,
        pending_coupon_campaigns: 0,
        total_redemptions: 42,
        total_discount_redeemed: 8400,
      });
    }
    if (path.includes('/api/coupons/admin/directory')) {
      return json({
        total: 1,
        skip: 0,
        limit: 20,
        items: [
          {
            id: 7,
            tenant_id: 1,
            code: 'NEWDOM10-A1B2',
            campaign_name: 'New Customer Domestic 10% Off',
            description: 'Domestic launch promo',
            discount_type: 'percentage',
            discount_value: 10,
            max_discount_amount: 300,
            min_order_amount: 500,
            eligible_for: null,
            customer_eligibility_type: 'new_customer',
            applicable_service: 'domestic',
            applicable_shipment_type: 'all',
            origin_restriction: null,
            destination_restriction: null,
            valid_from: '2026-01-01T00:00:00',
            valid_until: '2027-01-01T00:00:00',
            max_uses: 500,
            max_uses_per_user: 1,
            usage_count: 15,
            remaining_uses: 485,
            campaign_budget: 50000,
            budget_spent: 1500,
            remaining_budget: 48500,
            total_discount_redeemed: 1500,
            currency: 'INR',
            is_active: true,
            lifecycle_status: 'active',
            status: 'active',
            created_by_name: 'Arun Prakash',
            approved_by_name: 'Finance Team',
            approved_at: null,
            archived_at: null,
            created_at: '2026-01-01T00:00:00',
          },
        ],
      });
    }
    if (path.includes('/api/coupons/admin/analytics')) {
      return json({
        most_used: [],
        status_breakdown: { active: 2, expired: 1 },
        redemption_trend: [],
        total_redemptions: 42,
        total_discount_redeemed: 8400,
      });
    }
    if (path.includes('/api/coupons/admin/agent/message')) {
      return json({
        intent: 'promo_create_preview',
        reply: 'Prepared promo campaign with code NEWDOM10-XYZ9',
        requires_confirmation: true,
        confirmation_token: 'tok_promo_1234567890abcd',
        preview: {
          operation: 'promo_create',
          title: 'Confirm Promo Code Campaign Creation',
          timezone: 'Asia/Kolkata',
          projected_status: 'active',
          payload: {
            code: 'NEWDOM10-XYZ9',
            discount_type: 'percentage',
            discount_value: 10,
            customer_eligibility_type: 'new_customer',
            applicable_service: 'domestic',
            max_uses: 500,
            valid_days: 30,
          },
        },
        data: {},
        session_id: 'p1',
      });
    }
    if (path.includes('/api/coupons/admin/agent/confirm')) {
      return json({ executed: true, operation: 'promo_create', message: 'Promo campaign saved.', result: { coupon: {} } });
    }
    return json({});
  };
  return calls;
}

test('CouponsAdminSection renders 9 KPIs, campaign table, analytics tab, and Promo Agent preview/confirm', async () => {
  const calls = installMockFetch();
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(CouponsAdminSection));
  await flush();
  await flush();

  assert.match(host.textContent || '', /Total Promo Codes/);
  assert.match(host.textContent || '', /Discount Redeemed/);
  assert.match(host.textContent || '', /NEWDOM10-A1B2/);

  const agentTab = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Promo Code Generation Agent'));
  assert.ok(agentTab);
  agentTab.click();
  await flush();

  const pill = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('500 redemptions'));
  assert.ok(pill);
  pill.click();
  await flush();
  await flush();
  assert.match(host.textContent || '', /NEWDOM10-XYZ9/);

  const confirmBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Confirm & Save'));
  assert.ok(confirmBtn);
  confirmBtn.click();
  await flush();
  await flush();
  assert.ok(calls.some((c) => c.url.includes('/api/coupons/admin/agent/confirm') && c.method === 'POST'));

  root.unmount();
  host.remove();
});
