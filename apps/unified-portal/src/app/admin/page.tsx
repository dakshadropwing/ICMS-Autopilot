'use client';

import { useEffect } from 'react';

export default function AdminRedirectPage() {
  useEffect(() => {
    const adminUrl =
      process.env.NEXT_PUBLIC_ADMIN_URL ||
      (typeof window !== 'undefined' && window.location.port === '3000'
        ? `${window.location.protocol}//${window.location.hostname}:3001`
        : 'http://localhost:3001');

    window.location.replace(adminUrl);
  }, []);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 text-gray-600 gap-3">
      <div className="w-8 h-8 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      <p className="text-sm font-medium">Redirecting to Admin Portal...</p>
    </div>
  );
}
