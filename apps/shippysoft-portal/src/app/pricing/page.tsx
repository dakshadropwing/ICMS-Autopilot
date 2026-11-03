import type { Metadata } from 'next';
import PricingClient from './PricingClient';

export const metadata: Metadata = {
  title: 'Global Tariffs & Rate Engine — International Air Courier | Shippy Soft',
  description: 'Instant multi-carrier rate arbitrage for international shipping from India to 220+ countries. Guaranteed lowest tariffs, free doorstep pickup and automated CSB-V filing.',
};

export default function PricingPage() {
  return <PricingClient />;
}
