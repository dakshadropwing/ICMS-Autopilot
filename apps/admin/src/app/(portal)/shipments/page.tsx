'use client';

import { Suspense } from 'react';
import ShipmentsSection from '../components/ShipmentsSection';
import { useAuth } from '@/contexts/AuthContext';

export default function Page() {
  const { user } = useAuth();
  return (
    <Suspense fallback={null}>
      <ShipmentsSection userRole={user?.role ?? ''} />
    </Suspense>
  );
}
