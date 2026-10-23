import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sign In | UniEx',
  description: 'Sign in to your UniEx account to track shipments and book deliveries.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
