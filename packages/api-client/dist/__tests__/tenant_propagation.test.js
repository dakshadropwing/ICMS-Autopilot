/**
 * Scenario: Tenant context propagation & JWT refresh
 *
 * Given a user accessing customer-frontend on tenant subdomain
 * When the app initializes API client
 * Then X-Tenant-ID header is automatically attached to all outgoing requests
 */
import assert from 'node:assert/strict';
import { initApiClient, getTenantId, getTenantSlug, setToken, getToken, setRefreshToken, getRefreshToken, request, } from '../core.js';
async function runTests() {
    console.log('--- Testing Tenant Context Propagation ---');
    // 1. Initialize API client with tenant context (as when customer-frontend loads on tenant subdomain)
    initApiClient({ tenantId: 42, tenantSlug: 'tenant-express' });
    assert.equal(getTenantId(), '42', 'Tenant ID should be set to 42');
    assert.equal(getTenantSlug(), 'tenant-express', 'Tenant slug should be set to tenant-express');
    // Mock global fetch to capture headers of outgoing requests
    let capturedHeaders = {};
    let capturedUrl = '';
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input, init) => {
        capturedUrl = String(input);
        capturedHeaders = init?.headers || {};
        return new Response(JSON.stringify({ status: 'ok' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
        });
    });
    try {
        // Perform outgoing request
        await request('/api/v1/profile');
        console.log('Captured URL:', capturedUrl);
        console.log('Captured Headers:', capturedHeaders);
        // Verify X-Tenant-ID header is automatically attached
        assert.equal(capturedHeaders['X-Tenant-ID'], '42', 'X-Tenant-ID header must be automatically attached to outgoing request');
        assert.equal(capturedHeaders['x-tenant-slug'], 'tenant-express', 'x-tenant-slug header must be automatically attached to outgoing request');
        console.log('✓ Scenario: Tenant context propagation passed!');
        // 2. Test JWT Auto-Refresh on 401 Unauthorized
        console.log('--- Testing JWT Auto-Refresh on 401 ---');
        setToken('expired-access-token');
        setRefreshToken('valid-refresh-token');
        let requestCount = 0;
        globalThis.fetch = (async (input, init) => {
            const url = String(input);
            requestCount++;
            // When refresh endpoint is called
            if (url.includes('/api/auth/refresh')) {
                return new Response(JSON.stringify({
                    access_token: 'new-fresh-access-token',
                    refresh_token: 'new-rotated-refresh-token',
                }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }
            // First call to protected endpoint returns 401
            if (requestCount === 1) {
                return new Response(JSON.stringify({ detail: 'Token expired' }), {
                    status: 401,
                    headers: { 'Content-Type': 'application/json' },
                });
            }
            // Retry call with new access token succeeds
            const reqHeaders = init?.headers || {};
            assert.equal(reqHeaders['Authorization'], 'Bearer new-fresh-access-token', 'Retried request must include new access token');
            assert.equal(reqHeaders['X-Tenant-ID'], '42', 'Retried request must still preserve X-Tenant-ID');
            return new Response(JSON.stringify({ data: 'protected data' }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
            });
        });
        const res = await request('/api/v1/orders');
        assert.equal(res.data, 'protected data');
        assert.equal(getToken(), 'new-fresh-access-token');
        assert.equal(getRefreshToken(), 'new-rotated-refresh-token');
        console.log('✓ JWT auto-refresh on 401 passed!');
        // 3. Test handling 401 failure when refresh token is invalid
        console.log('--- Testing 401 Failure without refresh token ---');
        setToken('stale-token');
        setRefreshToken(null); // No refresh token
        let unauthorizedEventFired = false;
        // Mock window & location
        globalThis.window = {
            location: {
                hostname: 'localhost',
                protocol: 'http:',
                pathname: '/dashboard',
                search: '?tab=shipments',
                href: '',
            },
            dispatchEvent: (event) => {
                if (event?.type === 'uniex:unauthorized') {
                    unauthorizedEventFired = true;
                }
            },
        };
        globalThis.CustomEvent = class CustomEvent {
            constructor(type) {
                this.type = type;
            }
        };
        globalThis.fetch = (async () => {
            return new Response(JSON.stringify({ detail: 'Invalid credentials' }), {
                status: 401,
                headers: { 'Content-Type': 'application/json' },
            });
        });
        await assert.rejects(async () => {
            await request('/api/v1/secure-data');
        }, /Invalid credentials/);
        assert.equal(getToken(), null, 'Access token should be cleared');
        assert.equal(getRefreshToken(), null, 'Refresh token should be cleared');
        assert.equal(unauthorizedEventFired, true, 'uniex:unauthorized event must be dispatched');
        assert.equal(globalThis.window.location.href, '/login?redirect=%2Fdashboard%3Ftab%3Dshipments', 'Should redirect to login with encoded redirect parameter');
        console.log('✓ 401 Unauthorized redirect passed!');
    }
    finally {
        globalThis.fetch = originalFetch;
        delete globalThis.window;
        delete globalThis.CustomEvent;
    }
    console.log('All frontend unit tests passed successfully!');
}
runTests().catch((err) => {
    console.error('Test failed:', err);
    process.exit(1);
});
//# sourceMappingURL=tenant_propagation.test.js.map