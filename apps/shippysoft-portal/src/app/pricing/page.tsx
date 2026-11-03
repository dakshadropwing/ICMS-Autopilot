import type { Metadata } from 'next';
import PricingClient from './PricingClient';

export const metadata: Metadata = {
  title: 'Pricing & Tariffs — International Courier Rates | UniEx',
  description: 'Calculate live international shipping rates from India to 220+ countries. Transparent tariffs with no hidden charges, free doorstep pickup and packaging.',
};

export default function PricingPage() {
  return <PricingClient />;
}
