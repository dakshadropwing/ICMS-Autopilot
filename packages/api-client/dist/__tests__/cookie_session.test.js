/**
 * Scenario: browser apps authenticate with httpOnly cookies and never handle tokens.
 *  - every API call is credentialed, names its app, and never carries an Authorization header
 *  - state-changing calls carry the session's CSRF token (fetched lazily); safe calls do not need it
 *  - a stale CSRF token is replaced and the call retried once
 *  - the CSRF token from login/refresh/session responses is captured; sign-out forgets it
 *  - nothing is written to localStorage except the non-secret session hint
 *  - restoreSession never redirects and skips the network when this browser has no session marker
 */
import assert from 'node:assert/strict';
import { setAppId, request, getCsrfToken, setCsrfToken, clearSession, restoreSession, withCookieAuth, } from '../core.js';
async function runTests() {
    const store = new Map();
    globalThis.localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => void store.set(k, String(v)),
        removeItem: (k) => void store.delete(k),
    };
    const events = [];
    globalThis.window = {
        location: { hostname: 'localhost', protocol: 'http:', pathname: '/dashboard', search: '', href: '' },
        dispatchEvent: (e) => { events.push(e.type); return true; },
    };
    globalThis.CustomEvent = class {
        constructor(t) { this.type = t; }
    };
    const calls = [];
    let sessionStatus = 200;
    let postStatuses = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input, init) => {
        const url = String(input);
        calls.push({ url, method: (init?.method || 'GET').toUpperCase(), headers: new Headers(init?.headers), credentials: init?.credentials });
        const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
        if (url.endsWith('/api/auth/session')) {
            return sessionStatus === 200 ? json(200, { user: { id: 1 }, csrf_token: 'v1.9.session' }) : json(sessionStatus, { detail: 'Not authenticated' });
        }
        if (url.endsWith('/api/auth/refresh'))
            return json(401, { detail: 'Not authenticated' });
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes((init?.method || 'GET').toUpperCase())) {
            const status = postStatuses.shift() ?? 200;
            return status === 200 ? json(200, { ok: true }) : json(status, { detail: 'CSRF validation failed.' });
        }
        return json(200, { ok: true });
    });
    try {
        setAppId('admin');
        // Safe request: credentialed, app id, no Authorization, no CSRF lookup.
        await request('/api/things');
        assert.equal(calls.length, 1);
        assert.equal(calls[0].credentials, 'include');
        assert.equal(calls[0].headers.get('x-uniex-app'), 'admin');
        assert.equal(calls[0].headers.get('authorization'), null);
        // A caller-supplied Authorization header is stripped.
        const stripped = await withCookieAuth({ headers: { Authorization: 'Bearer leaked' } });
        assert.equal(new Headers(stripped.headers).get('authorization'), null);
        // State-changing request: CSRF token fetched once from /auth/session, then sent.
        calls.length = 0;
        await request('/api/things', { method: 'POST', body: '{}' });
        assert.deepEqual(calls.map((c) => c.method + ' ' + c.url.split('/api')[1]), ['GET /auth/session', 'POST /things']);
        assert.equal(calls[1].headers.get('x-csrf-token'), 'v1.9.session');
        assert.equal(getCsrfToken(), 'v1.9.session');
        calls.length = 0;
        await request('/api/things', { method: 'DELETE' });
        assert.equal(calls.length, 1, 'token is cached');
        // Stale CSRF token: one refresh of the token and one retry.
        calls.length = 0;
        postStatuses = [403];
        await request('/api/things', { method: 'PUT', body: '{}' });
        assert.deepEqual(calls.map((c) => c.method + ' ' + c.url.split('/api')[1]), ['PUT /things', 'GET /auth/session', 'PUT /things']);
        // Responses that carry csrf_token (login, refresh, session) update the in-memory token.
        clearSession();
        assert.equal(getCsrfToken(), null);
        globalThis.fetch = (async () => new Response(JSON.stringify({ csrf_token: 'v1.9.fromlogin', email: 'a@b.c' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
        await request('/api/auth/login', { method: 'POST', body: '{}' });
        assert.equal(getCsrfToken(), 'v1.9.fromlogin');
        // Nothing but the non-secret hint is stored; sign-out removes it (and any token a previous release stored).
        assert.deepEqual([...store.keys()], ['uniex_session_hint']);
        store.set('icms_token', 'old-release-token');
        clearSession();
        assert.deepEqual([...store.keys()], []);
        // restoreSession: no marker -> no network call.
        let networkCalls = 0;
        globalThis.fetch = (async (input, init) => {
            networkCalls++;
            const url = String(input);
            if (url.endsWith('/api/auth/session')) {
                return sessionStatus === 200
                    ? new Response(JSON.stringify({ user: { id: 7 }, csrf_token: 'v1.9.restored' }), { status: 200 })
                    : new Response(JSON.stringify({ detail: 'Not authenticated' }), { status: 401 });
            }
            return new Response(JSON.stringify({ detail: 'Not authenticated' }), { status: 401 });
        });
        assert.equal(await restoreSession(), null);
        assert.equal(networkCalls, 0, 'anonymous visitor: no requests');
        // With a marker: restores the user and the CSRF token, no redirect.
        setCsrfToken('v1.9.x'); // writes the hint
        sessionStatus = 200;
        clearSession();
        store.set('uniex_session_hint', '1');
        const restored = await restoreSession();
        assert.equal(restored?.user.id, 7);
        assert.equal(getCsrfToken(), 'v1.9.restored');
        // Expired session: refresh fails -> null, marker cleared, and no redirect / unauthorized event.
        sessionStatus = 401;
        store.set('uniex_session_hint', '1');
        events.length = 0;
        assert.equal(await restoreSession(), null);
        assert.equal(store.has('uniex_session_hint'), false);
        assert.equal(events.includes('uniex:unauthorized'), false);
        assert.equal(globalThis.window.location.href, '', 'restoreSession must not redirect');
        console.log('cookie session handling OK');
    }
    finally {
        globalThis.fetch = originalFetch;
        delete globalThis.window;
        delete globalThis.CustomEvent;
        delete globalThis.localStorage;
    }
}
runTests().catch((e) => { console.error(e); process.exit(1); });
//# sourceMappingURL=cookie_session.test.js.map