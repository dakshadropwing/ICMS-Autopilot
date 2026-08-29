import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const url = request.nextUrl.clone();
  const hostname = request.headers.get('host') || '';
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

  // Subdomain routing rules
  if (hostname.startsWith('admin.')) {
    if (pathname === '/') {
      url.pathname = '/admin-pickup-executive';
      return NextResponse.rewrite(url);
    }
  } else if (hostname.startsWith('superadmin.')) {
    if (pathname === '/') {
      url.pathname = '/superadmin';
      return NextResponse.rewrite(url);
    }
  } else if (hostname.startsWith('customer.')) {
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
