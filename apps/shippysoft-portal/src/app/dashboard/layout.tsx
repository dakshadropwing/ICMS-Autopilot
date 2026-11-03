import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'My Dashboard | UniEx',
  description: 'Manage your shipments, KYC documents and account from your UniEx dashboard.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
