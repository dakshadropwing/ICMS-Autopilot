'use client';

import ShipmentsSection from '../components/ShipmentsSection';
import { useAuth } from '@/contexts/AuthContext';

export default function Page() {
  const { user } = useAuth();
  return <ShipmentsSection userRole={user?.role ?? ''} />;
}