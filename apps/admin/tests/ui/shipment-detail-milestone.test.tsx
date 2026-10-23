import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ShipmentDetailModal from '../../src/app/(portal)/components/ShipmentDetailModal';

declare function test(name: string, fn: () => void | Promise<void>): void;
declare const expect: (actual: unknown) => {
  toBe(expected: unknown): void;
  toBeTruthy(): void;
};

const SHIPMENT = {
  id: 9,
  booking_number: 'ICMS-DETAIL-0009',
  awb_number: 'AWB9',
  status: 'in_transit',
  sender_name: 'Sender',
  receiver_name: 'Receiver',
  receiver_city: 'Dubai',
  receiver_country: 'AE',
  courier_name: 'DHL',
  total_price: 100,
  created_at: '2026-10-20T10:00:00Z',
  tracking_events: [],
  payment_status: 'paid',
};

(globalThis as unknown as { fetch: typeof fetch }).fetch = (async () =>
  new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;

function milestoneSelect(): HTMLSelectElement {
  const select = Array.from(document.querySelectorAll('select')).find((el) =>
    Array.from(el.options).some((o) => o.value === 'customs_cleared'),
  );
  expect(Boolean(select)).toBe(true);
  return select as HTMLSelectElement;
}

test('milestone status chosen in the detail view survives a re-render with new shipment data', () => {
  const onClose = () => {};
  const { rerender } = render(<ShipmentDetailModal shipment={SHIPMENT} onClose={onClose} onRefresh={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: /timeline/i }));
  fireEvent.click(screen.getByRole('button', { name: /add milestone/i }));
  fireEvent.change(milestoneSelect(), { target: { value: 'out_for_delivery' } });
  expect(milestoneSelect().value).toBe('out_for_delivery');

  rerender(<ShipmentDetailModal shipment={{ ...SHIPMENT, tracking_events: [] }} onClose={onClose} onRefresh={() => {}} />);
  expect(milestoneSelect().value).toBe('out_for_delivery');
  cleanup();
});
