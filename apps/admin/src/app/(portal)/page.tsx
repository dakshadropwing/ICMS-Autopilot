'use client';

import DashboardSection from './components/DashboardSection';

export { default as StaffSection } from './components/StaffSection';
export { default as CustomersSection } from './components/CustomersSection';
export { default as CouponsAdminSection } from './components/CouponsAdminSection';

export default function AdminDashboardPage() {
  return <DashboardSection />;
}
