import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'FAQ | UniEx',
  description: 'Answers to common questions about UniEx international shipping, pricing, customs and tracking.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
