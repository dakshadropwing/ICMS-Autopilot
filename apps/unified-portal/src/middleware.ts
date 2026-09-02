import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const url = request.nextUrl.clone();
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

  // Customer portal: customer.<domain> or app.<domain> → /customer section
  const hostname = (request.headers.get('host') || '').toLowerCase();
  if (hostname.startsWith('customer.') || hostname.startsWith('app.')) {
    if (pathname === '/') {
      url.pathname = '/customer';
      return NextResponse.rewrite(url);
    }
    if (pathname === '/login') {
      url.pathname = '/customer/login';
      return NextResponse.rewrite(url);
    }
  }

  // Field/rider portal: pickup.<domain>
  if (hostname.startsWith('pickup.') || hostname.startsWith('pickupexecutive.')) {
    if (pathname === '/') {
      url.pathname = '/delivery';
      return NextResponse.rewrite(url);
    }
    if (pathname === '/login') {
      url.pathname = '/login';
      return NextResponse.rewrite(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
