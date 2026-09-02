import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const url = request.nextUrl.clone();
  const hostname = (request.headers.get('host') || '').toLowerCase();
  const pathname = url.pathname;

  // Skip static assets, Next.js internal files, and API proxy routes
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/images') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  // Domain & Subdomain Routing — generic patterns only, no tenant-specific hostnames.
  // 1. Super Admin: superadmin.<any-domain>  →  canonical /super-admin/*
  if (hostname.startsWith('superadmin.')) {
    if (pathname === '/') {
      url.pathname = '/super-admin';
      return NextResponse.rewrite(url);
    }
    if (pathname === '/login') {
      url.pathname = '/super-admin/login';
      return NextResponse.rewrite(url);
    }
  }
  // 2. Tenant Admin: admin.<any-domain>
  else if (hostname.startsWith('admin.')) {
    if (pathname === '/') {
      url.pathname = '/admin';
      return NextResponse.rewrite(url);
    }
    if (pathname === '/login') {
      url.pathname = '/admin/login';
      return NextResponse.rewrite(url);
    }
  }
  // 3. Field Portal: pickup.<any-domain> or pickupexecutive.<any-domain>  →  canonical /delivery
  else if (hostname.startsWith('pickup.') || hostname.startsWith('pickupexecutive.')) {
    if (pathname === '/') {
      url.pathname = '/delivery';
      return NextResponse.rewrite(url);
    }
    if (pathname === '/login') {
      // Field staff use the admin/staff login (all roles are handled there)
      url.pathname = '/admin/login';
      return NextResponse.rewrite(url);
    }
  }
  // 4. Customer Portal: customer.<any-domain> or app.<any-domain>
  else if (hostname.startsWith('customer.') || hostname.startsWith('app.')) {
    if (pathname === '/') {
      url.pathname = '/customer';
      return NextResponse.rewrite(url);
    }
    if (pathname === '/login') {
      url.pathname = '/customer/login';
      return NextResponse.rewrite(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
