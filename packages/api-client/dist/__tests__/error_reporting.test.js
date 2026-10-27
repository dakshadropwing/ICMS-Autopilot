/**
 * Scenario: browser errors are reported sanitized, deduplicated and rate-limited, and the reporter can never raise,
 * recurse, or send anything but the documented fields.
 */
import assert from 'node:assert/strict';
import { setAppId, reportClientError, sanitizeClientText, installErrorReporting, _resetErrorReportingForTests } from '../core.js';
async function run() {
    // sanitization
    const dirty = 'failed for someone@example.com with Authorization: Bearer abcdef.ghijkl.mnopqr and password=hunter2 at ' +
        'https://customer.example/_next/static/a.js?token=s3cr3tT0ken#frag phone +91 98000 12345 cookie uniex_portal_at=abc123cookie';
    const clean = sanitizeClientText(dirty, 500);
    for (const leaked of ['someone@example.com', 'abcdef.ghijkl', 'hunter2', 's3cr3tT0ken', '98000 12345', 'abc123cookie', '#frag']) {
        assert.ok(!clean.includes(leaked), `leaked ${leaked}: ${clean}`);
    }
    assert.equal(sanitizeClientText('x'.repeat(1000), 500).length, 500);
    assert.equal(sanitizeClientText(null, 10), '');
    const calls = [];
    let status = 204;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input, init) => {
        calls.push({ url: String(input), init: init ?? {} });
        return new Response(null, { status });
    });
    globalThis.window = { location: { hostname: 'localhost', protocol: 'http:', pathname: '/dashboard/shipments/42', search: '?token=abc' },
        addEventListener: (type, fn) => { listeners[type] = fn; }, dispatchEvent: () => true };
    const listeners = {};
    try {
        // no app id yet: nothing is sent
        assert.equal(await reportClientError('error', new Error('early')), false);
        setAppId('portal');
        _resetErrorReportingForTests();
        const err = new Error('Cannot read properties of undefined for someone@example.com');
        err.stack = 'TypeError: x\n    at render (https://customer.example/a.js?token=s3cr3tT0ken:1:2)';
        assert.equal(await reportClientError('render', err, 'abc1234'), true);
        assert.equal(calls.length, 1);
        const sent = JSON.parse(String(calls[0].init.body));
        assert.deepEqual(Object.keys(sent).sort(), ['app', 'kind', 'message', 'release', 'route', 'stack']); // nothing else is sent
        assert.equal(sent.app, 'portal');
        assert.equal(sent.route, '/dashboard/shipments/42'); // no query string
        assert.equal(sent.release, 'abc1234');
        assert.ok(!JSON.stringify(sent).includes('someone@example.com') && !JSON.stringify(sent).includes('s3cr3tT0ken'));
        assert.equal(calls[0].init.keepalive, true);
        assert.ok(calls[0].url.endsWith('/api/client-errors'));
        // duplicates are dropped
        assert.equal(await reportClientError('render', err, 'abc1234'), false);
        assert.equal(calls.length, 1);
        // noise is ignored
        assert.equal(await reportClientError('error', 'ResizeObserver loop limit exceeded'), false);
        assert.equal(await reportClientError('error', 'Script error.'), false);
        // per-page budget
        let accepted = 0;
        for (let i = 0; i < 30; i++)
            if (await reportClientError('error', `distinct failure ${i}`))
                accepted++;
        assert.ok(accepted <= 9 && calls.length <= 10, `sent ${calls.length}`);
        // network failure and server rejection never raise
        _resetErrorReportingForTests();
        globalThis.fetch = (async () => { throw new TypeError('Failed to fetch'); });
        assert.equal(await reportClientError('error', 'will fail to send'), false);
        status = 429;
        globalThis.fetch = (async () => new Response(null, { status }));
        assert.equal(await reportClientError('error', 'rate limited by server'), false);
        // window handlers
        _resetErrorReportingForTests();
        globalThis.fetch = (async (input, init) => { calls.push({ url: String(input), init: init ?? {} }); return new Response(null, { status: 204 }); });
        installErrorReporting({ release: 'r1' });
        assert.ok(listeners['error'] && listeners['unhandledrejection']);
        const before = calls.length;
        listeners['unhandledrejection']({ reason: new Error('unhandled thing') });
        await new Promise((r) => setTimeout(r, 20));
        assert.equal(calls.length, before + 1);
        assert.equal(JSON.parse(String(calls[calls.length - 1].init.body)).kind, 'unhandledrejection');
        console.log('client error reporting OK');
    }
    finally {
        globalThis.fetch = originalFetch;
        delete globalThis.window;
    }
}
run().catch((e) => { console.error(e); process.exit(1); });
//# sourceMappingURL=error_reporting.test.js.map