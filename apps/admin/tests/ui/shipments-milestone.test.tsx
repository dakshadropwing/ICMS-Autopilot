import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { AddTrackingScanModal } from '../../src/app/(portal)/components/ShipmentsSection';
import FullScreenPortal from '../../src/components/FullScreenPortal';

declare function test(name: string, fn: () => void | Promise<void>): void;
declare const expect: (actual: unknown) => {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toContain(part: string): void;
};

type FetchCall = { url: string; init: RequestInit };

function mockFetch(respond: () => Response | Promise<Response>): FetchCall[] {
  const calls: FetchCall[] = [];
  (globalThis as unknown as { fetch: typeof fetch }).fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    return respond();
  }) as typeof fetch;
  return calls;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function renderModal(overrides: Partial<{ onClose: () => void; onDone: () => void }> = {}) {
  const onClose = overrides.onClose ?? (() => {});
  const onDone = overrides.onDone ?? (() => {});
  render(<AddTrackingScanModal shipmentId={7} bookingNumber="ICMS-TEST-0007" onClose={onClose} onDone={onDone} />);
  return {
    select: screen.getByRole('combobox') as HTMLSelectElement,
    submit: () => fireEvent.submit(document.querySelector('form') as HTMLFormElement),
    location: screen.getByPlaceholderText(/gateway hub mumbai/i) as HTMLInputElement,
  };
}

test('selected milestone status is kept across repeated changes', () => {
  const { select } = renderModal();
  expect(select.value).toBe('in_transit');
  fireEvent.change(select, { target: { value: 'customs_cleared' } });
  expect(select.value).toBe('customs_cleared');
  fireEvent.change(select, { target: { value: 'out_for_delivery' } });
  fireEvent.change(select, { target: { value: 'customs_cleared' } });
  expect(select.value).toBe('customs_cleared');
  cleanup();
});

test('submit sends the exact selected status to the tracking endpoint', async () => {
  const calls = mockFetch(() => jsonResponse(201, { id: 1, status: 'customs_cleared' }));
  const { select, submit } = renderModal();
  fireEvent.change(select, { target: { value: 'customs_cleared' } });
  submit();
  await waitFor(() => expect(calls.length).toBe(1));
  expect(calls[0].url).toContain('/api/shipments/7/tracking');
  expect(calls[0].init.method).toBe('POST');
  const body = JSON.parse(String(calls[0].init.body));
  expect(body.status).toBe('customs_cleared');
  cleanup();
});

test('a failed save keeps the entered data, shows the error and does not close', async () => {
  mockFetch(() => jsonResponse(500, { detail: 'boom' }));
  let closed = false;
  const { select, submit, location } = renderModal({ onClose: () => { closed = true; } });
  fireEvent.change(select, { target: { value: 'customs_cleared' } });
  fireEvent.change(location, { target: { value: 'Chennai Customs' } });
  submit();
  await waitFor(() => expect(screen.queryByText('Failed to append tracking milestone') !== null).toBe(true));
  expect(select.value).toBe('customs_cleared');
  expect(location.value).toBe('Chennai Customs');
  expect(closed).toBe(false);
  cleanup();
});

test('a successful save calls onDone and closes the modal', async () => {
  mockFetch(() => jsonResponse(201, { id: 2, status: 'customs_cleared' }));
  let closed = false;
  let done = false;
  const { select, submit } = renderModal({ onClose: () => { closed = true; }, onDone: () => { done = true; } });
  fireEvent.change(select, { target: { value: 'customs_cleared' } });
  submit();
  await waitFor(() => expect(closed).toBe(true));
  expect(done).toBe(true);
  cleanup();
});

test('modal is portalled to body with a fixed full-viewport overlay', () => {
  render(
    <FullScreenPortal>
      <AddTrackingScanModal shipmentId={7} bookingNumber="ICMS-TEST-0007" onClose={() => {}} onDone={() => {}} />
    </FullScreenPortal>,
  );
  const overlay = document.querySelector('.fixed.inset-0') as HTMLElement | null;
  expect(overlay !== null).toBe(true);
  expect(overlay?.parentElement === document.body).toBe(true);
  cleanup();
});

test('escape closes the modal and background scrolling is restored on unmount', () => {
  let closed = false;
  document.body.style.overflow = 'auto';
  renderModal({ onClose: () => { closed = true; } });
  expect(document.body.style.overflow).toBe('hidden');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(closed).toBe(true);
  cleanup();
  expect(document.body.style.overflow).toBe('auto');
});
