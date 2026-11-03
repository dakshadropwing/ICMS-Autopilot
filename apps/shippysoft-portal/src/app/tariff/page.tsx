import type { Metadata } from 'next';
import PricingClient from '../pricing/PricingClient';

export const metadata: Metadata = {
  title: 'Official Courier Tariffs — Express International Rates | UniEx',
  description: 'View standard official air cargo tariffs from India to 220+ destinations worldwide.',
};

export default function TariffPage() {
  return <PricingClient />;
}
