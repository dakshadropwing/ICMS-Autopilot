import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'My Dashboard | ICMS-AUTOPILOT',
  description: 'Manage your shipments, KYC documents and account from your ICMS-AUTOPILOT dashboard.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
