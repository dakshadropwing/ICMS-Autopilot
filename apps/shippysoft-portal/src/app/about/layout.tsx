import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'About Us | UniEx',
  description: 'Learn about UniEx and how we move international shipments for individuals and businesses.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
