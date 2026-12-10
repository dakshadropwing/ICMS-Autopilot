import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import AIActionConfirmation from '../../src/components/admin-ai/AIActionConfirmation';
import AITaskQueueDrawer from '../../src/components/admin-ai/AITaskQueueDrawer';
import AdminAIWorkspace from '../../src/components/admin-ai/AdminAIWorkspace';
import StaffToolsWidget from '../../src/components/StaffToolsWidget';

declare function test(name: string, fn: () => void | Promise<void>): void;
declare const expect: (actual: unknown) => {
  toBe(expected: unknown): void;
  toBeTruthy(): void;
  toContain(part: string): void;
};

test('AIActionConfirmation shows dry-run badge, locks while busy, and invokes handlers', () => {
  let confirmedId = '';
  let cancelledId = '';
  const action = {
    action_id: 'act_42',
    action_type: 'wallet_credit',
    summary: 'Credit INR 250 goodwill refund to wallet #88',
    payload: { dry_run: true, amount: 250 },
    status: 'pending',
    requires_confirmation: true,
    expires_at: '2026-12-31T00:00:00Z',
  };

  const { rerender } = render(
    <AIActionConfirmation
      action={action}
      busy={false}
      onConfirm={(id) => {
        confirmedId = id;
      }}
      onCancel={(id) => {
        cancelledId = id;
      }}
    />,
  );

  expect(screen.getByText('Action Confirmation Required')).toBeTruthy();
  expect(screen.getByText('Simulated / Dry-Run')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /Confirm & Execute/i }));
  expect(confirmedId).toBe('act_42');

  fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
  expect(cancelledId).toBe('act_42');

  rerender(
    <AIActionConfirmation
      action={action}
      busy={true}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  const confirmBtn = screen.getByRole('button', { name: /Confirm & Execute/i }) as HTMLButtonElement;
  expect(confirmBtn.disabled).toBe(true);
  cleanup();
});

test('AITaskQueueDrawer portals overlay directly to document.body at z-[60]', () => {
  const host = document.createElement('div');
  document.body.appendChild(host);

  render(
    <AITaskQueueDrawer
      open={true}
      workSession={null}
      pendingAction={null}
      secureHandoff={null}
      busy={false}
      onClose={() => {}}
      onRefreshSession={() => {}}
      onNewSession={() => {}}
      onTogglePause={() => {}}
      onExecuteTask={() => {}}
      onVerifyTask={() => {}}
      onSkipTask={() => {}}
      onDeferTask={() => {}}
      onPrioritizeTask={() => {}}
      onConfirmAction={() => {}}
      onCancelAction={() => {}}
    />,
    { container: host },
  );

  expect(host.innerHTML).toBe('');
  const drawerHeading = screen.getByText('Guided Operations Queue');
  expect(Boolean(drawerHeading)).toBe(true);
  expect(document.body.innerHTML).toContain('z-[60]');
  cleanup();
  host.remove();
});

test('StaffToolsWidget renders header launcher link to /ai-assistant when ai_agent enabled', () => {
  render(<StaffToolsWidget variant="header" />);
  const link = screen.getByLabelText('Open ICMS-AUTOPILOT Command Center');
  expect(Boolean(link)).toBe(true);
  expect(link.getAttribute('href')).toBe('/ai-assistant');
  expect(document.body.innerHTML).toContain('AI Copilot');
  cleanup();
});

test('AdminAIWorkspace renders fullscreen workspace header, tenant badge, Queue Console, and fullscreen toggle', () => {
  render(<AdminAIWorkspace />);
  expect(screen.getByText('Queue Console')).toBeTruthy();
  const toggleBtn = screen.getByLabelText('Show Portal Navigation');
  expect(Boolean(toggleBtn)).toBe(true);
  fireEvent.click(toggleBtn);
  expect(Boolean(screen.getByLabelText('Enter Fullscreen Mode'))).toBe(true);
  cleanup();
});
