'use client';

import { useAuth } from '@/contexts/AuthContext';
import ShipmentsSection from '../components/ShipmentsSection';

export default function Page() {
  const { user } = useAuth();
  return <ShipmentsSection userRole={user?.role ?? ''} />;
}