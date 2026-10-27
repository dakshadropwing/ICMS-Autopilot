/**
 * Scenario: Tenant context propagation & JWT refresh
 *
 * Given a user accessing customer-frontend on tenant subdomain
 * When the app initializes API client
 * Then X-Tenant-ID header is automatically attached to all outgoing requests
 */
import assert from 'node:assert/strict';
import {
  initApiClient,
  setTenantId,
  getTenantId,
  setTenantSlug,
  getTenantSlug,
  setAppId,
  request,
} from '../core.js';

async function runTests() {
  console.log('--- Testing Tenant Context Propagation ---');

  // 1. Initialize API client with tenant context (as when customer-frontend loads on tenant subdomain)
  initApiClient({ tenantId: 42, tenantSlug: 'tenant-express' });
  setAppId('portal');

  assert.equal(getTenantId(), '42', 'Tenant ID should be set to 42');
  assert.equal(getTenantSlug(), 'tenant-express', 'Tenant slug should be set to tenant-express');

  // Mock global fetch to capture headers of outgoing requests
  let capturedHeaders: Record<string, string> = {};
  let capturedUrl: string = '';

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedHeaders = Object.fromEntries(new Headers(init?.headers).entries());
    return new Response(JSON.stringify({ status: 'ok' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    // Perform outgoing request
    await request<{ status: string }>('/api/v1/profile');

    console.log('Captured URL:', capturedUrl);
    console.log('Captured Headers:', capturedHeaders);

    // Verify X-Tenant-ID header is automatically attached
    assert.equal(
      capturedHeaders['x-tenant-id'],
      '42',
      'X-Tenant-ID header must be automatically attached to outgoing request'
    );
    assert.equal(
      capturedHeaders['x-tenant-slug'],
      'tenant-express',
      'x-tenant-slug header must be automatically attached to outgoing request'
    );
    console.log('✓ Scenario: Tenant context propagation passed!');

    // 2. Cookie refresh on 401: the refresh cookie is rotated by the backend, the original call is retried
    console.log('--- Testing cookie refresh on 401 ---');
    let requestCount = 0;
    let refreshCalled = false;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requestCount++;
      const reqHeaders = new Headers(init?.headers);

      if (url.includes('/api/auth/refresh')) {
        refreshCalled = true;
        assert.equal(init?.credentials, 'include', 'refresh must send the httpOnly cookies');
        assert.equal(reqHeaders.get('x-uniex-app'), 'portal');
        assert.equal(init?.body, undefined, 'refresh token must not be sent from JavaScript');
        return new Response(JSON.stringify({ csrf_token: 'v1.9.new' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // First call to protected endpoint returns 401
      if (requestCount === 1) {
        return new Response(JSON.stringify({ detail: 'Token expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // Retry succeeds; it still carries credentials and the tenant header, and no bearer token
      assert.equal(init?.credentials, 'include');
      assert.equal(reqHeaders.get('authorization'), null, 'no Authorization header from the browser');
      assert.equal(reqHeaders.get('x-tenant-id'), '42', 'Retried request must still preserve X-Tenant-ID');
      return new Response(JSON.stringify({ data: 'protected data' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const res = await request<{ data: string }>('/api/v1/orders');
    assert.equal(res.data, 'protected data');
    assert.equal(refreshCalled, true);
    console.log('✓ cookie refresh on 401 passed!');

    // 3. Test handling 401 failure when refresh token is invalid
    console.log('--- Testing 401 Failure when the refresh cookie is rejected ---');

    let unauthorizedEventFired = false;
    // Mock window & location
    (globalThis as any).window = {
      location: {
        hostname: 'localhost',
        protocol: 'http:',
        pathname: '/dashboard',
        search: '?tab=shipments',
        href: '',
      },
      dispatchEvent: (event: any) => {
        if (event?.type === 'uniex:unauthorized') {
          unauthorizedEventFired = true;
        }
      },
    };
    (globalThis as any).CustomEvent = class CustomEvent {
      type: string;
      constructor(type: string) {
        this.type = type;
      }
    };

    globalThis.fetch = (async () => {
      // every call, including the refresh attempt, is rejected
      return new Response(JSON.stringify({ detail: 'Invalid credentials' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    await assert.rejects(
      async () => {
        await request('/api/v1/secure-data');
      },
      /Invalid credentials/
    );

    assert.equal(unauthorizedEventFired, true, 'uniex:unauthorized event must be dispatched');
    assert.equal(
      (globalThis as any).window.location.href,
      '/login?redirect=%2Fdashboard%3Ftab%3Dshipments',
      'Should redirect to login with encoded redirect parameter'
    );
    console.log('✓ 401 Unauthorized redirect passed!');
  } finally {
    globalThis.fetch = originalFetch;
    delete (globalThis as any).window;
    delete (globalThis as any).CustomEvent;
  }

  console.log('All frontend unit tests passed successfully!');
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
