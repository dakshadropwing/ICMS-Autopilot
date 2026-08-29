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

  // Exact domain & subdomain routing rules:
  // 1. Super Admin domain: superadminuniex.santhoshv.xyz
  if (hostname.includes('superadminuniex') || hostname.startsWith('superadmin.')) {
    if (pathname === '/') {
      url.pathname = '/superadmin';
      return NextResponse.rewrite(url);
    }
  } 
  // 2. Admin & Pickup Executive domain: adminuniex.santhoshv.xyz
  else if (hostname.includes('adminuniex') || hostname.startsWith('admin.')) {
    if (pathname === '/') {
      url.pathname = '/admin-pickup-executive';
      return NextResponse.rewrite(url);
    }
  } 
  // 3. Customer domain: uniex.santhoshv.xyz
  else if (hostname.includes('uniex.santhoshv.xyz') || hostname.startsWith('customer.')) {
    if (pathname === '/') {
      url.pathname = '/customer';
      return NextResponse.rewrite(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
