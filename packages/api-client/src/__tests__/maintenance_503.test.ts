/**
 * Scenario: a maintenance 503 is surfaced consistently to every app.
 * request() throws MaintenanceError (message = server message), publishes `uniex:maintenance`, and
 * publishes `uniex:maintenance-cleared` once a later call succeeds. Other 503s stay plain errors.
 */
import assert from 'node:assert/strict';
import { request, isMaintenanceError, MAINTENANCE_EVENT, MAINTENANCE_CLEARED_EVENT } from '../core.js';

async function runTests() {
  const events: Array<{ type: string; detail?: any }> = [];
  (globalThis as any).window = {
    location: { hostname: 'localhost', protocol: 'http:', pathname: '/', search: '' },
    dispatchEvent: (e: any) => { events.push({ type: e.type, detail: e.detail }); return true; },
  };
  (globalThis as any).CustomEvent = class { type: string; detail: any; constructor(t: string, i?: any) { this.type = t; this.detail = i?.detail; } };

  const originalFetch = globalThis.fetch;
  const reply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    (globalThis.fetch = (async () => new Response(JSON.stringify(body), { status, headers })) as typeof fetch);

  reply(503, { detail: 'Upgrading tenant', maintenance: true, scope: 'tenant', expires_at: '2026-10-28T10:00:00Z', retry_after_seconds: 120 });
  await assert.rejects(request('/api/shipments'), (err: any) => {
    assert.ok(isMaintenanceError(err));
    assert.equal(err.message, 'Upgrading tenant');
    assert.equal(err.info.scope, 'tenant');
    assert.equal(err.info.expiresAt, '2026-10-28T10:00:00Z');
    assert.equal(err.info.retryAfterSeconds, 120);
    return true;
  });
  assert.equal(events.at(-1)?.type, MAINTENANCE_EVENT);
  assert.equal(events.at(-1)?.detail.message, 'Upgrading tenant');

  reply(200, { ok: true });
  await request('/api/health');
  assert.equal(events.at(-1)?.type, MAINTENANCE_CLEARED_EVENT);

  const before = events.length;
  reply(503, { detail: 'upstream down' });
  await assert.rejects(request('/api/shipments'), (err: any) => !isMaintenanceError(err) && err.message === 'upstream down');
  assert.equal(events.length, before);

  globalThis.fetch = originalFetch;
  console.log('maintenance 503 handling OK');
}

runTests().catch((e) => { console.error(e); process.exit(1); });
