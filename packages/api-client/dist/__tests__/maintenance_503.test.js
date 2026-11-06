/**
 * Scenario: a maintenance 503 is surfaced consistently to every app.
 * request() throws MaintenanceError (message = server message), publishes `uniex:maintenance`, and
 * publishes `uniex:maintenance-cleared` once a later call succeeds. Other 503s stay plain errors.
 */
import assert from 'node:assert/strict';
import { request, isMaintenanceError, MAINTENANCE_EVENT, MAINTENANCE_CLEARED_EVENT } from '../core.js';
async function runTests() {
    const events = [];
    globalThis.window = {
        location: { hostname: 'localhost', protocol: 'http:', pathname: '/', search: '' },
        dispatchEvent: (e) => { events.push({ type: e.type, detail: e.detail }); return true; },
    };
    globalThis.CustomEvent = class {
        constructor(t, i) { this.type = t; this.detail = i?.detail; }
    };
    const originalFetch = globalThis.fetch;
    const reply = (status, body, headers = {}) => (globalThis.fetch = (async () => new Response(JSON.stringify(body), { status, headers })));
    reply(503, { detail: 'Upgrading tenant', maintenance: true, scope: 'tenant', expires_at: '2026-10-28T10:00:00Z', retry_after_seconds: 120 });
    await assert.rejects(request('/api/shipments'), (err) => {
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
    await assert.rejects(request('/api/shipments'), (err) => !isMaintenanceError(err) && err.message === 'upstream down');
    assert.equal(events.length, before);
    globalThis.fetch = originalFetch;
    console.log('maintenance 503 handling OK');
}
runTests().catch((e) => { console.error(e); process.exit(1); });
//# sourceMappingURL=maintenance_503.test.js.map