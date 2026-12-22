import React from 'react';
import { act, render, screen } from '@testing-library/react';
import {
  HubCustodyAndCyclePanel,
  HubInterHubTransfersTab,
  HubLineHallsTab,
  HubCrewShiftsPanel,
} from '../../src/components/hub/HubExtendedTabs';

declare function test(name: string, fn: () => void | Promise<void>): void;
declare const expect: (actual: unknown) => {
  toBe(expected: unknown): void;
  toBeTruthy(): void;
  toContain(part: string): void;
};

test('HubCustodyAndCyclePanel renders physical custody, scan & reconcile controls', async () => {
  await act(async () => {
    render(<HubCustodyAndCyclePanel hubId={1} />);
  });
  expect(screen.getByText(/Verified Physical Custody/i)).toBeTruthy();
  expect(screen.getByText('Log Scan')).toBeTruthy();
  expect(screen.getByText('Reconcile')).toBeTruthy();
});

test('HubInterHubTransfersTab renders inter-hub linehaul handover filters & history', async () => {
  await act(async () => {
    render(<HubInterHubTransfersTab hubId={1} allHubs={[]} />);
  });
  expect(screen.getByText(/Inter-Hub Linehaul Handovers/i)).toBeTruthy();
  expect(screen.getByText('incoming')).toBeTruthy();
  expect(screen.getByText('outgoing')).toBeTruthy();
  expect(screen.getByText('history')).toBeTruthy();
});

test('HubLineHallsTab renders dispatch line halls and staged shipment indicator', async () => {
  await act(async () => {
    render(<HubLineHallsTab hubId={1} selectedInventoryIds={[101, 102]} />);
  });
  expect(screen.getByText('Dispatch Line Halls & Sorting Lanes (0)')).toBeTruthy();
  expect(screen.getByText('Add Hall')).toBeTruthy();
  expect(screen.getByText('Add Lane')).toBeTruthy();
  expect(document.body.textContent).toContain('No sorting lanes configured yet.');
});

test('HubCrewShiftsPanel renders staff shift & attendance controls', async () => {
  await act(async () => {
    render(
      <HubCrewShiftsPanel
        hubId={1}
        staffList={[
          {
            id: 10,
            full_name: 'Ramesh',
            email: 'ramesh@uniex.local',
            role: 'sorting_staff',
            is_active: true,
          } as any,
        ]}
        canManageStaff={true}
      />
    );
  });
  expect(screen.getByText(/Crew Shifts & Attendance/i)).toBeTruthy();
  expect(screen.getByText('Schedule Shift')).toBeTruthy();
  expect(document.body.textContent).toContain('Ramesh (sorting staff)');
});
