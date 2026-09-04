'use client';

import OpsConsoleSection from '../components/OpsConsoleSection';
import { useAuth } from '@/contexts/AuthContext';

// Roles that may view this page (enforced by AdminLayout — this is defence in depth)
const ALLOWED_ROLES = ['admin', 'superadmin', 'operations'];

export default function Page() {
  const { user } = useAuth();
  if (user && !ALLOWED_ROLES.includes(user.role)) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-gray-500 font-semibold">
        Access restricted to operations and admin roles.
      </div>
    );
  }
  return <OpsConsoleSection />;
}
