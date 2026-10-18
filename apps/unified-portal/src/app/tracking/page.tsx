import type { Metadata } from 'next';
import TrackPage from '../track/page';

export const metadata: Metadata = {
  title: 'Tracking — Live International Air Waybill Status | UniEx',
  description: 'Track your international courier shipment in real-time. Live milestone updates, transit events, and customs tracking.',
};

export default function TrackingPage() {
  return <TrackPage />;
}
