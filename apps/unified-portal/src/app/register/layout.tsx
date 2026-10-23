import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Create Account | UniEx',
  description: 'Create a UniEx account to book international shipments and track your parcels.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
