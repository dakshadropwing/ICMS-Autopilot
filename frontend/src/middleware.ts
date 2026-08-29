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

  // Domain & Subdomain Dedicated Page Routing Rules
  // 1. Super Admin: superadminuniex.santhoshv.xyz
  if (hostname.includes('superadminuniex') || hostname.startsWith('superadmin.')) {
    if (pathname === '/') {
      url.pathname = '/superadmin';
      return NextResponse.rewrite(url);
    }
    if (pathname === '/login') {
      url.pathname = '/superadmin/login';
      return NextResponse.rewrite(url);
    }
  } 
  // 2. Admin Operations: adminuniex.santhoshv.xyz
  else if (hostname.includes('adminuniex') || hostname.startsWith('admin.')) {
    if (pathname === '/') {
      url.pathname = '/admin';
      return NextResponse.rewrite(url);
    }
    if (pathname === '/login') {
      url.pathname = '/admin/login';
      return NextResponse.rewrite(url);
    }
  } 
  // 3. Pickup Executive: pickupuniex.santhoshv.xyz
  else if (hostname.includes('pickupuniex') || hostname.startsWith('pickup.') || hostname.startsWith('pickupexecutive.')) {
    if (pathname === '/') {
      url.pathname = '/pickup-executive';
      return NextResponse.rewrite(url);
    }
    if (pathname === '/login') {
      url.pathname = '/pickup-executive/login';
      return NextResponse.rewrite(url);
    }
  }
  // 4. Customer: uniex.santhoshv.xyz
  else if (hostname.includes('uniex.santhoshv.xyz') || hostname.startsWith('customer.')) {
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
