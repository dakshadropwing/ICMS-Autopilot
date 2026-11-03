import type { Metadata } from 'next';
import PricingClient from '../pricing/PricingClient';

export const metadata: Metadata = {
  title: 'Official Courier Tariffs & Arbitrage Rates | Shippy Soft',
  description: 'View standard official air cargo tariffs from India to 220+ destinations worldwide via Shippy Soft.',
};

export default function TariffPage() {
  return <PricingClient />;
}
