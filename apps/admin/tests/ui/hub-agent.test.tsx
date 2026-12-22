import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import HubAgentPreviewCard from '../../src/components/hub-agent/HubAgentPreviewCard';
import HubAgentWorkspace from '../../src/components/hub-agent/HubAgentWorkspace';
import SectionHubAIAssistant from '../../src/components/hub-agent/SectionHubAIAssistant';
import type {
  HubAgentCapabilitiesOut,
  HubAgentContextOut,
  HubAgentOverviewOut,
} from '../../src/lib/hubAgentApi';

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

const SAMPLE_OVERVIEW: HubAgentOverviewOut = {
  total_hubs: 3,
  active_hubs: 2,
  total_inventory: 145,
  total_over_48h: 9,
  total_pending_handovers: 4,
  total_open_exceptions: 2,
  total_staff: 18,
  total_on_duty_staff: 12,
  total_daily_capacity: 9000,
  hubs: [
    {
      id: 7,
      name: 'Chennai Central',
      code: 'MAA-01',
      city: 'Chennai',
      hub_type: 'mother_hub',
      is_active: true,
      daily_capacity: 5000,
      inventory_count: 85,
      over_48h_count: 5,
      pending_handovers: 3,
      open_exceptions: 1,
      staff_count: 10,
      on_duty_staff_count: 7,
    },
  ],
};

const SAMPLE_CAPS: HubAgentCapabilitiesOut = {
  role: 'admin',
  tenant_id: 1,
  allowed_intents: ['hub_list', 'hub_create', 'hub_merge', 'handover_accept'],
  can_manage_hubs: true,
  can_operate_floor: true,
  can_manage_staff: true,
};

const SAMPLE_CONTEXT: HubAgentContextOut = {
  hub_id: 7,
  hub_name: 'Chennai Central',
  hub_code: 'MAA-01',
  hub_type: 'mother_hub',
  is_active: true,
  capacity: { daily_capacity: 5000, utilized: 85 },
  operational_summary: { pending_handovers: 3 },
  aging_summary: { over_48h_count: 5 },
  report_snapshot: { sla_pct: 96.2 },
  timestamp: '2026-12-15T15:30:00Z',
};

test('HubAgentPreviewCard renders merge consolidation preview, executing lock, and committed receipt', () => {
  cleanup();
  let confirmed = 0;
  const { rerender } = render(
    <HubAgentPreviewCard
      intent="hub_merge"
      preview={{
        source_hub_id: 5,
        source_hub_name: 'Old Anna Nagar',
        target_hub_id: 7,
        target_hub_name: 'Chennai Central',
        open_shipments_to_transfer: 14,
        closed_shipments_preserved: 210,
        current_inventory_count: 14,
        staff_to_transfer: 4,
        projected_target_load: 99,
        target_daily_capacity: 5000,
        merged_pincodes_count: 12,
      }}
      pendingConfirmation={true}
      executing={false}
      onConfirm={() => {
        confirmed += 1;
      }}
      onCancel={() => {}}
    />,
  );

  expect(screen.getByTestId('hub-merge-preview')).toBeTruthy();
  expect(document.body.textContent).toContain('Old Anna Nagar');
  expect(document.body.textContent).toContain('Chennai Central');
  expect(document.body.textContent).toContain('210');

  const btn = screen.getByTestId('hub-preview-confirm-btn') as HTMLButtonElement;
  expect(btn.disabled).toBe(false);
  fireEvent.click(btn);
  expect(confirmed).toBe(1);

  rerender(
    <HubAgentPreviewCard
      intent="hub_merge"
      preview={{
        source_hub_name: 'Old Anna Nagar',
        target_hub_name: 'Chennai Central',
        open_shipments_to_transfer: 14,
      }}
      pendingConfirmation={true}
      executing={true}
      onConfirm={() => {
        confirmed += 1;
      }}
    />,
  );
  expect((screen.getByTestId('hub-preview-confirm-btn') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByTestId('hub-preview-confirm-btn'));
  expect(confirmed).toBe(1);

  rerender(
    <HubAgentPreviewCard
      intent="hub_merge"
      pendingConfirmation={false}
      actionResult={{
        success: true,
        hub_id: 7,
        transferred_shipments: 14,
        transferred_staff: 4,
      }}
    />,
  );
  expect(screen.getByTestId('hub-action-receipt')).toBeTruthy();
  expect(document.body.textContent).toContain('Shipments Transferred: 14');
});

test('HubAgentPreviewCard shows create/handover previews and expired/cancelled states', () => {
  cleanup();
  const { rerender } = render(
    <HubAgentPreviewCard
      intent="hub_create"
      preview={{
        name: 'Coimbatore Hub',
        code: 'CBE-01',
        hub_type: 'spoke',
        city: 'Coimbatore',
        daily_capacity: 3000,
        manager_name: 'Vikram Ops',
      }}
      pendingConfirmation={true}
      expired={true}
      onConfirm={() => {}}
    />,
  );
  expect(screen.getByTestId('hub-create-preview')).toBeTruthy();
  expect(document.body.textContent).toContain('CBE-01');
  expect(document.body.textContent).toContain('expired or invalidated');

  rerender(
    <HubAgentPreviewCard
      intent="handover_accept"
      preview={{
        handover_id: 19,
        handover_no: 'HO-2026-0019',
        status: 'arrived',
        action: 'accept',
        total_shipments: 22,
      }}
      cancelled={true}
    />,
  );
  expect(screen.getByTestId('hub-handover-preview')).toBeTruthy();
  expect(document.body.textContent).toContain('HO-2026-0019');
  expect(document.body.textContent).toContain('Operation cancelled');
});

test('HubAgentWorkspace loads overview, scopes hub context, executes confirmed action once', async () => {
  cleanup();
  const calls = installMockFetch((url) => {
    if (url.endsWith('/api/ai/hub/overview')) {
      return { data: SAMPLE_OVERVIEW };
    }
    if (url.endsWith('/api/ai/hub/capabilities')) {
      return { data: SAMPLE_CAPS };
    }
    if (url.endsWith('/api/ai/hub/7/context')) {
      return { data: SAMPLE_CONTEXT };
    }
    if (url.endsWith('/api/ai/hub/message')) {
      return {
        data: {
          session_id: 'hub_ws_test1',
          status: 'needs_confirmation',
          intent: 'hub_create',
          reply: 'Confirm creating Coimbatore Hub (CBE-01).',
          pending_confirmation: true,
          confirmation_token: 'tok_hub_create_1234567890abcdef',
          confirmation_expires_at: '2026-12-15T16:00:00Z',
          preview: {
            name: 'Coimbatore Hub',
            code: 'CBE-01',
            hub_type: 'spoke',
            city: 'Coimbatore',
            daily_capacity: 3000,
          },
          missing_fields: [],
        },
      };
    }
    if (url.endsWith('/api/ai/hub/confirm')) {
      return {
        data: {
          session_id: 'hub_ws_test1',
          status: 'action_taken',
          intent: 'hub_create',
          reply: 'Created Coimbatore Hub (#88).',
          pending_confirmation: false,
          action_result: {
            success: true,
            hub_id: 88,
            code: 'CBE-01',
            name: 'Coimbatore Hub',
          },
          missing_fields: [],
        },
      };
    }
    return { status: 404, ok: false, data: { detail: 'Not found' } };
  });

  render(<HubAgentWorkspace />);

  await waitFor(() => {
    expect(screen.getByTestId('metric-active-hubs').textContent).toContain('2 / 3');
  });

  // Scope prompt to Chennai Central (#7)
  fireEvent.click(screen.getByTestId('hub-scope-item-7'));
  await waitFor(() => {
    expect(screen.getByTestId('selected-hub-context-panel')).toBeTruthy();
    expect(screen.getByTestId('hub-agent-scope-pill').textContent).toContain('Chennai Central');
  });

  // Send message scoped to hub_id = 7
  const textarea = screen.getByLabelText('Hub Management Agent message input') as HTMLTextAreaElement;
  fireEvent.change(textarea, {
    target: { value: 'Create spoke hub Coimbatore Hub code CBE-01 in Coimbatore capacity 3000' },
  });
  fireEvent.click(screen.getByTestId('hub-agent-send-btn'));

  await waitFor(() => {
    expect(screen.getByTestId('hub-create-preview')).toBeTruthy();
    expect(screen.getByTestId('hub-agent-state-badge').textContent).toContain('Awaiting Confirmation');
  });

  const msgCall = calls.find((c) => c.url.endsWith('/api/ai/hub/message'));
  expect(msgCall).toBeTruthy();
  expect(JSON.parse(msgCall!.body!).hub_id).toBe(7);

  // Confirm execution
  fireEvent.click(screen.getByTestId('hub-preview-confirm-btn'));

  await waitFor(() => {
    expect(screen.getByTestId('hub-action-receipt')).toBeTruthy();
    expect(screen.getByTestId('hub-agent-state-badge').textContent).toContain('Completed');
  });

  const confirmCall = calls.find((c) => c.url.endsWith('/api/ai/hub/confirm'));
  expect(confirmCall).toBeTruthy();
  expect(Boolean(confirmCall!.headers['Idempotency-Key'])).toBe(true);
});

test('SectionHubAIAssistant toggles open, scopes to hubId, and notifies host on action_taken', async () => {
  cleanup();
  let completedCount = 0;
  installMockFetch((url) => {
    if (url.endsWith('/api/ai/hub/overview')) {
      return { data: SAMPLE_OVERVIEW };
    }
    if (url.endsWith('/api/ai/hub/message')) {
      return {
        data: {
          session_id: 'hub_sec_1',
          status: 'needs_confirmation',
          intent: 'hub_status',
          reply: 'Confirm activating hub?',
          pending_confirmation: true,
          confirmation_token: 'tok_sec_confirm_1234567890abcdef',
          preview: {
            hub_id: 7,
            hub_name: 'Chennai Central',
            current_is_active: false,
            requested_is_active: true,
          },
          missing_fields: [],
        },
      };
    }
    if (url.endsWith('/api/ai/hub/confirm')) {
      return {
        data: {
          session_id: 'hub_sec_1',
          status: 'action_taken',
          intent: 'hub_status',
          reply: 'Hub Chennai Central activated.',
          pending_confirmation: false,
          action_result: { hub_id: 7, is_active: true },
          missing_fields: [],
        },
      };
    }
    return { data: {} };
  });

  render(
    <SectionHubAIAssistant
      section="hubs"
      hubId={7}
      onActionCompleted={() => {
        completedCount += 1;
      }}
    />,
  );

  fireEvent.click(screen.getByTestId('section-hub-ai-toggle'));
  await waitFor(() => {
    expect(screen.getByPlaceholderText(/Create hub Coimbatore Hub/i)).toBeTruthy();
  });

  const input = screen.getByPlaceholderText(/Create hub Coimbatore Hub/i);
  fireEvent.change(input, { target: { value: 'Activate Chennai Central' } });
  fireEvent.click(screen.getByLabelText('Send Hub AI prompt'));

  await waitFor(() => {
    expect(screen.getByTestId('hub-status-preview')).toBeTruthy();
  });
  expect(completedCount).toBe(0);

  fireEvent.click(screen.getByTestId('hub-preview-confirm-btn'));
  await waitFor(() => {
    expect(completedCount).toBe(1);
  });
});

test('SectionHubAIAssistant renders section-specific titles across all Hub pages/tabs', () => {
  cleanup();
  const sections = [
    ['hubs', 'Hub Management AI Copilot'],
    ['overview', 'Hub Workspace AI Assistant'],
    ['inventory', 'In-Hub Inventory & Custody AI'],
    ['handovers', 'Inter-Hub Handover AI'],
    ['dispatch', 'Dispatch Halls & Lanes AI'],
    ['staff', 'Hub Crew & Shifts AI'],
    ['reports', 'Hub Reports AI Analyst'],
  ] as const;

  for (const [sec, expectedTitle] of sections) {
    cleanup();
    render(<SectionHubAIAssistant section={sec} hubId={7} />);
    const root = screen.getByTestId(`section-hub-ai-${sec}`);
    expect(root.textContent).toContain(expectedTitle);
  }
});
